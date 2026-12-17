import assert from "node:assert/strict";
import fs from "node:fs";
import { streamText, Output } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { chatOutputSchema, createChatStream, readChatEvents, providerError } from "../lib/chat-output.ts";
import { checkAnalysisSupport } from "../lib/analysis-support.ts";

const valid = { category: "support", priority: "high", draft: "Prosimy o opis problemu z linkiem.", needs_review: true };
let count = 0;
const encoder = new TextEncoder();

async function generate(text, finishReason = "stop", refusal = false, format = "json") {
  const provider = createOpenRouter({
    apiKey: "test-only",
    fetch: async (_url, init) => {
      const request = JSON.parse(init.body);
      if (format === "json") {
        assert.equal(request.response_format.type, "json_schema");
        assert.equal(request.response_format.json_schema.strict, true);
        assert.equal(request.response_format.json_schema.schema.additionalProperties, false);
        assert.deepEqual(request.response_format.json_schema.schema.required.sort(),
          ["category", "draft", "needs_review", "priority"]);
        assert.equal(request.provider.require_parameters, true);
      } else {
        assert.equal(request.response_format, undefined);
      }
      const part = (delta, finish_reason) => ({
        id: "test", object: "chat.completion.chunk", created: 1, model: "test",
        choices: [{ index: 0, delta, finish_reason }],
      });
      const middle = Math.floor(text.length / 2);
      const events = [
        part(refusal ? { refusal: "Refused" } : { content: text.slice(0, middle) }, null),
        part({ content: text.slice(middle) }, null),
        part({}, finishReason),
      ];
      return new Response(events.map(e => "data: " + JSON.stringify(e) + "\n\n").join("") +
        "data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } });
    },
  });
  const result = streamText({
    model: provider("test/model", format === "json" ? { provider: { require_parameters: true } } : {}),
    output: format === "json" ? Output.object({ schema: chatOutputSchema }) : Output.text(),
    prompt: "test",
    include: { rawChunks: true },
    maxRetries: 0,
    onError: () => {},
  });
  const events = [];
  for await (const event of readChatEvents(createChatStream(result, () => {}, format))) events.push(event);
  return events;
}

function expectError(events, code) {
  assert.equal(events.at(-1)?.type, "error");
  assert.equal(events.at(-1)?.code, code);
  assert.equal(events.some(e => e.type === "result"), false);
  count++;
}

const success = await generate(JSON.stringify(valid));
assert.deepEqual(success.at(-1), { type: "result", value: valid });
assert.ok(success.filter(e => e.type === "delta").length >= 1);
count++;
const shortText = "Konsultacja trwa 45 minut i kosztuje 150 zł brutto.";
const textEvents = await generate(shortText, "stop", false, "text");
assert.deepEqual(textEvents.at(-1), { type: "text-result", text: shortText }); count++;
expectError(await generate(shortText, "length", false, "text"), "TRUNCATED");
expectError(await generate("", "content_filter", false, "text"), "REFUSED");

// Przypadki z niepoprawne_wyniki.json materiałów lekcji, zachowane dla powtarzalnego testu.
const fixtures = JSON.parse(fs.readFileSync(new URL("./fixtures/invalid-results.json", import.meta.url), "utf8"));
for (const fixture of fixtures) {
  assert.equal(chatOutputSchema.safeParse(fixture).success, false);
  expectError(await generate(JSON.stringify(fixture)), "INVALID_FORMAT");
}
expectError(await generate("To nie jest JSON."), "INVALID_FORMAT");
// Podany schemat dopuszcza dowolny string. Nie dodajemy ograniczenia minLength.
assert.equal(chatOutputSchema.safeParse({ ...valid, draft: "" }).success, true); count++;
expectError(await generate(JSON.stringify({ ...valid, priority: "urgent" })), "INVALID_FORMAT");
expectError(await generate(JSON.stringify({ ...valid, needs_review: "true" })), "INVALID_FORMAT");
expectError(await generate('{"category":"support"', "length"), "TRUNCATED");
expectError(await generate(JSON.stringify(valid), "length"), "TRUNCATED");
expectError(await generate("", "content_filter"), "REFUSED");
expectError(await generate("", "stop", true), "REFUSED");

const interrupted = createChatStream({
  stream: new ReadableStream({
    start(c) {
      c.enqueue({ type: "text-delta", text: '{"draft":' });
      c.enqueue({ type: "abort" }); c.close();
    },
  }),
  output: Promise.reject(new Error("test")),
});
const interruptedEvents = [];
for await (const event of readChatEvents(interrupted)) interruptedEvents.push(event);
expectError(interruptedEvents, "STREAM_INTERRUPTED");
const brokenStream = createChatStream({
  stream: new ReadableStream({ start(c) { c.error(new Error("network")); } }),
  output: Promise.reject(new Error("network")),
});
const brokenEvents = [];
for await (const event of readChatEvents(brokenStream)) brokenEvents.push(event);
expectError(brokenEvents, "STREAM_INTERRUPTED");

assert.equal(providerError({ statusCode: 400 }, true).code, "UNSUPPORTED_MODEL"); count++;
assert.equal(providerError({ statusCode: 402 }, true).code, "PROVIDER_ERROR"); count++;
assert.equal(providerError({ statusCode: 503 }, true).code, "PROVIDER_ERROR"); count++;
assert.equal(providerError({ statusCode: 429 }, true).code, "RATE_LIMIT"); count++;
const upstreamFailure = createChatStream({
  stream: new ReadableStream({
    start(c) { c.enqueue({ type: "error", error: { statusCode: 503 } }); c.close(); },
  }),
  output: Promise.reject(new Error("provider")),
});
const failureEvents = [];
for await (const event of readChatEvents(upstreamFailure)) failureEvents.push(event);
expectError(failureEvents, "PROVIDER_ERROR");

// Kontrola możliwości modelu korzysta wyłącznie z lokalnej odpowiedzi testowej.
const catalogue = (parameters) => async () => Response.json({
  data: [{ id: "test/model", supported_parameters: parameters }],
});
assert.equal(await checkAnalysisSupport("test/model", catalogue(["structured_outputs"])), "supported"); count++;
assert.equal(await checkAnalysisSupport("test/model", catalogue(["response_format"])), "unsupported"); count++;
assert.equal(await checkAnalysisSupport("missing/model", catalogue(["structured_outputs"])), "unsupported"); count++;
assert.equal(await checkAnalysisSupport("test/model", async () => { throw new Error("offline"); }), "unavailable"); count++;
assert.equal(await checkAnalysisSupport("test/model", async () => Response.json({ bad: true })), "unavailable"); count++;

// Protokół musi obsługiwać podział ramki i polskiego znaku między porcjami sieci.
const bytes = encoder.encode(JSON.stringify({ type: "result", value: valid }) + "\n");
const split = new ReadableStream({
  start(c) { for (const byte of bytes) c.enqueue(Uint8Array.of(byte)); c.close(); },
});
const decoded = [];
for await (const event of readChatEvents(split)) decoded.push(event);
assert.deepEqual(decoded, [{ type: "result", value: valid }]); count++;
await assert.rejects(async () => {
  const broken = new ReadableStream({
    start(c) { c.enqueue(encoder.encode('{"type":"result"')); c.close(); },
  });
  for await (const event of readChatEvents(broken)) void event;
}); count++;

console.log("JSON i streaming — zaliczone sprawdzenia:", count, "(bez połączenia z modelem)");
