import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { streamText } from "ai";
import { hasSession, sameOrigin } from "@/lib/session";
import { chatInstructions, fewShotMessages } from "@/lib/chat-instructions";

type Message = { role: "user" | "assistant"; content: string };

function providerFailure(error: unknown) {
  let value = error;
  for (let i = 0; i < 5 && value && typeof value === "object"; i++) {
    const item = value as { statusCode?: number; status?: number; cause?: unknown };
    const status = item.statusCode ?? item.status;
    if (status === 401 || status === 403) return new Response("OpenRouter odrzucił klucz lub dostęp do modelu.", { status: 502 });
    if (status === 402) return new Response("Brak środków na koncie OpenRouter.", { status: 502 });
    if (status === 404) return new Response("OpenRouter nie znalazł modelu. Sprawdź OPENROUTER_MODEL.", { status: 502 });
    if (status === 429) return new Response("Limit zapytań OpenRouter. Spróbuj później.", { status: 429 });
    value = item.cause;
  }
  return new Response("Nie udało się połączyć z OpenRouter. Sprawdź konfigurację i sieć.", { status: 502 });
}

export async function POST(request: Request) {
  if (!(await hasSession())) return new Response("Zaloguj się ponownie.", { status: 401 });
  if (!sameOrigin(request)) return new Response("Niedozwolone żądanie.", { status: 403 });
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  const model = process.env.OPENROUTER_MODEL?.trim();
  if (!apiKey || !model) {
    return new Response("Uzupełnij OPENROUTER_API_KEY i OPENROUTER_MODEL w .env.local.", { status: 503 });
  }

  const body = await request.json().catch(() => null);
  const history: unknown = body?.messages;
  if (!Array.isArray(history) || history.length % 2 !== 1 ||
      !history.every((m, i) => m?.role === (i % 2 ? "assistant" : "user") &&
        typeof m.content === "string" && m.content.trim())) {
    return new Response("Nieprawidłowa lub pusta wiadomość.", { status: 400 });
  }

  const messages: Message[] = history.map(({ role, content }) => ({ role, content }));
  try {
    const openrouter = createOpenRouter({ apiKey });
    const result = streamText({
      model: openrouter(model),
      instructions: chatInstructions,
      messages: [...fewShotMessages, ...messages],
      abortSignal: request.signal,
      maxRetries: 0,
      onError: () => {}, // Nie loguj danych dostawcy.
    });
    const reader = result.stream.getReader();
    let first = "";
    while (!first) {
      const { done, value } = await reader.read();
      if (done) return providerFailure(null);
      if (value.type === "error") {
        await reader.cancel();
        return providerFailure(value.error);
      }
      if (value.type === "abort") return providerFailure(null);
      if (value.type === "text-delta") first = value.text;
    }
    const stream = new ReadableStream<string>({
      start(controller) { controller.enqueue(first); },
      async pull(controller) {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) { controller.close(); return; }
            if (value.type === "error" || value.type === "abort") {
              controller.error(new Error("Przerwano odpowiedź."));
              return;
            }
            if (value.type === "text-delta") { controller.enqueue(value.text); return; }
          }
        } catch { controller.error(new Error("Przerwano odpowiedź.")); }
      },
      cancel() { return reader.cancel(); },
    });
    return new Response(stream.pipeThrough(new TextEncoderStream()), {
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (error) {
    return providerFailure(error);
  }
}
