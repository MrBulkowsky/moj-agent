import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { Output, streamText } from "ai";
import { hasSession, sameOrigin } from "@/lib/session";
import { chatInstructions, fewShotMessages } from "@/lib/chat-instructions";
import { chatOutputSchema, createChatStream, providerError } from "@/lib/chat-output";

type Message = { role: "user" | "assistant"; content: string };

export async function POST(request: Request) {
  const fail = (status: number, code: string, message: string) =>
    Response.json({ type: "error", code, message }, { status, headers: { "Cache-Control": "no-store" } });
  if (!(await hasSession())) return fail(401, "UNAUTHORIZED", "Zaloguj się ponownie.");
  if (!sameOrigin(request)) return fail(403, "UNAUTHORIZED", "Niedozwolone żądanie.");
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  const model = process.env.OPENROUTER_MODEL?.trim();
  if (!apiKey || !model) {
    return fail(503, "CONFIG_MISSING", "Uzupełnij OPENROUTER_API_KEY i OPENROUTER_MODEL w .env.local.");
  }

  const body = await request.json().catch(() => null);
  const history: unknown = body?.messages;
  if (!Array.isArray(history) || history.length % 2 !== 1 ||
      !history.every((m, i) => m?.role === (i % 2 ? "assistant" : "user") &&
        typeof m.content === "string" && m.content.trim())) {
    return fail(400, "BAD_REQUEST", "Nieprawidłowa lub pusta wiadomość.");
  }

  const messages: Message[] = history.map(({ role, content }) => ({ role, content }));
  try {
    const openrouter = createOpenRouter({ apiKey });
    const abort = new AbortController();
    const result = streamText({
      model: openrouter(model),
      instructions: chatInstructions,
      messages: [...fewShotMessages, ...messages],
      output: Output.object({ schema: chatOutputSchema, name: "studio_nova_reply" }),
      maxOutputTokens: 1200,
      include: { rawChunks: true },
      abortSignal: AbortSignal.any([request.signal, abort.signal, AbortSignal.timeout(60000)]),
      maxRetries: 0,
      onError: () => {}, // Nie loguj danych dostawcy.
    });
    return new Response(createChatStream(result, () => abort.abort()), {
      headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (error) {
    return Response.json(providerError(error), { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
