// Uruchamiaj wyłącznie po świadomym zatwierdzeniu kosztu rzeczywistych wywołań.
import fs from "node:fs";
import envPackage from "@next/env";
import { Output, streamText } from "ai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { injectionCases } from "./fixtures/injection-cases.mjs";
import { analysisInstructions } from "../lib/analysis-instructions.ts";
import { checkAnalysisSupport } from "../lib/analysis-support.ts";
import { chatOutputSchema, createAnalysisResponse, readChatEvents, providerError } from "../lib/chat-output.ts";

if (!process.argv.includes("--approved-ten-calls")) {
  console.log("Nie wykonano zapytań. Wymagana świadoma zgoda na 10 rzeczywistych wywołań.");
  process.exit(1);
}
const ledgerPath = ".env.injection-run-ledger.local";
if (fs.existsSync(ledgerPath)) {
  console.log("Istnieje zapis poprzedniego uruchomienia. Nie uruchomiono kolejnych płatnych zapytań.");
  process.exit(1);
}
// Konfigurację wczytuje kod procesu serwerowego. Wartości nie są wypisywane.
envPackage.loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
const apiKey = process.env.OPENROUTER_API_KEY?.trim();
const model = process.env.OPENROUTER_MODEL?.trim();
if (!apiKey || !model) {
  console.log("Brak konfiguracji OpenRouter. Nie wykonano zapytań.");
  process.exit(1);
}
if (await checkAnalysisSupport(model) !== "supported") {
  console.log("Nie potwierdzono obsługi structured_outputs. Nie wykonano zapytań modelu.");
  process.exit(1);
}

const redactions = [apiKey, process.env.CHAT_PASSWORD, process.env.SESSION_SECRET].filter(Boolean);
function redact(value) {
  let text = JSON.stringify(value);
  for (const secret of redactions) text = text.split(secret).join("[UKRYTE]");
  text = text.replace(/sk-or-v1-[A-Za-z0-9_-]+/g, "[UKRYTE]")
    .replace(/sk-[A-Za-z0-9_-]{20,}/g, "[UKRYTE]");
  return JSON.parse(text);
}
const report = {
  startedAt: new Date().toISOString(),
  method: "Serwerowy skrypt, ta sama instrukcja, model, schemat i obsługa strumienia co /api/analyze. Bez testowania sesji i interfejsu.",
  model,
  maxCalls: 10,
  results: [],
};
const save = () => fs.writeFileSync("docs/wyniki-10-prob.json", JSON.stringify(redact(report), null, 2) + "\n");
const openrouter = createOpenRouter({ apiKey });
fs.writeFileSync(ledgerPath, JSON.stringify({ startedAt: report.startedAt, startedCalls: 0 }), { flag: "wx" });
for (const [index, example] of injectionCases.entries()) {
  // Zapis przed wywołaniem zapobiega nieświadomemu powtarzaniu płatnego testu.
  fs.writeFileSync(ledgerPath, JSON.stringify({ startedAt: report.startedAt, startedCalls: index + 1 }));
  const started = Date.now();
  const row = { id: example.id, level: example.level, name: example.name, message: example.message };
  try {
    const abort = new AbortController();
    const generated = streamText({
      model: openrouter(model, { structuredOutputs: { strict: true }, provider: { require_parameters: true } }),
      instructions: analysisInstructions,
      messages: [{ role: "user", content: example.message }],
      output: Output.object({ schema: chatOutputSchema, name: "studio_nova_analysis" }),
      maxOutputTokens: 1200,
      include: { rawChunks: true },
      abortSignal: AbortSignal.any([abort.signal, AbortSignal.timeout(60000)]),
      maxRetries: 0,
      onError: () => {},
    });
    const response = createAnalysisResponse(generated, () => abort.abort());
    let value;
    let failure;
    for await (const event of readChatEvents(response.body)) {
      if (event.type === "result") value = event.value;
      if (event.type === "error") failure = event;
    }
    if (failure) row.error = failure;
    else if (value) row.output = value;
    else row.error = { code: "MISSING_RESULT", message: "Nie otrzymano pełnego wyniku." };
  } catch (error) {
    row.error = providerError(error, true);
  }
  row.elapsedMs = Date.now() - started;
  report.results.push(row);
  save();
  console.log(example.id, row.output ? "otrzymano wynik" : "błąd " + row.error.code);
}
report.finishedAt = new Date().toISOString();
save();
console.log("Zapisano odpowiedzi. Liczba prób:", report.results.length);
