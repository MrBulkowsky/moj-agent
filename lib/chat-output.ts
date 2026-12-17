import { z } from "zod";
import { NoObjectGeneratedError } from "ai";

export const chatOutputSchema = z.object({
  category: z.enum(["sales", "support", "billing", "unknown"]),
  priority: z.enum(["normal", "high"]),
  draft: z.string(),
  needs_review: z.boolean(),
}).strict();

export type ChatOutput = z.infer<typeof chatOutputSchema>;

// Wspólna funkcja dla końcowego wyniku endpointu i testów lokalnych.
export function validateAnalysis(value: unknown) {
  return chatOutputSchema.safeParse(value);
}

const errorCodeSchema = z.enum([
  "REFUSED", "TRUNCATED", "INVALID_FORMAT", "STREAM_INTERRUPTED",
  "PROVIDER_ERROR", "RATE_LIMIT", "UNAUTHORIZED", "CONFIG_MISSING", "BAD_REQUEST",
  "UNSUPPORTED_MODEL", "CAPABILITY_CHECK_FAILED",
]);
export const chatEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("delta"), text: z.string() }).strict(),
  z.object({ type: z.literal("result"), value: chatOutputSchema }).strict(),
  z.object({ type: z.literal("text-result"), text: z.string().min(1) }).strict(),
  z.object({ type: z.literal("error"), code: errorCodeSchema, message: z.string() }).strict(),
]);
export type ChatEvent = z.infer<typeof chatEventSchema>;
type ChatError = Extract<ChatEvent, { type: "error" }>;

export function generationError(code: "REFUSED" | "TRUNCATED" | "INVALID_FORMAT" | "STREAM_INTERRUPTED"): ChatError {
  const messages = {
    REFUSED: "Model odmówił przygotowania odpowiedzi. Wynik nie został zapisany.",
    TRUNCATED: "Odpowiedź została ucięta. Spróbuj ponownie z krótszą wiadomością.",
    INVALID_FORMAT: "Model zwrócił nieprawidłowy JSON lub dane niezgodne ze schematem. Spróbuj ponownie.",
    STREAM_INTERRUPTED: "Przerwano odbieranie odpowiedzi. Spróbuj ponownie.",
  };
  return { type: "error", code, message: messages[code] };
}

export function providerError(error: unknown, analysis = false): ChatError {
  if (NoObjectGeneratedError.isInstance(error)) {
    if (error.finishReason === "length") return generationError("TRUNCATED");
    if (error.finishReason === "content-filter") return generationError("REFUSED");
    return generationError("INVALID_FORMAT");
  }
  let value = error;
  for (let i = 0; i < 5 && value && typeof value === "object"; i++) {
    const item = value as { statusCode?: number; status?: number; cause?: unknown };
    const status = item.statusCode ?? item.status;
    if (analysis && (status === 400 || status === 404 || status === 422)) {
      return { type: "error", code: "UNSUPPORTED_MODEL", message: "OpenRouter odrzucił tryb analizy. Sprawdź, czy OPENROUTER_MODEL wskazuje model obsługujący structured_outputs i czy dostępny dostawca obsługuje json_schema. Model nie został zmieniony." };
    }
    if (status === 401 || status === 403) return { type: "error", code: "PROVIDER_ERROR", message: "OpenRouter odrzucił klucz lub dostęp do modelu." };
    if (status === 402) return { type: "error", code: "PROVIDER_ERROR", message: "Brak środków na koncie OpenRouter." };
    if (status === 404) return { type: "error", code: "PROVIDER_ERROR", message: "OpenRouter nie znalazł modelu." };
    if (status === 429) return { type: "error", code: "RATE_LIMIT", message: "Limit zapytań OpenRouter. Spróbuj później." };
    value = item.cause;
  }
  return { type: "error", code: "PROVIDER_ERROR", message: "Nie udało się odebrać odpowiedzi OpenRouter. Sprawdź model, konfigurację i połączenie." };
}

type StreamPart = {
  type: string;
  text?: string;
  error?: unknown;
  finishReason?: string;
  rawValue?: unknown;
};

function isRefusal(raw: unknown) {
  if (!raw || typeof raw !== "object" || !("choices" in raw) || !Array.isArray(raw.choices)) return false;
  return raw.choices.some(choice => Boolean(
    choice && typeof choice === "object" &&
    ((choice.delta && typeof choice.delta.refusal === "string" && choice.delta.refusal.trim()) ||
     (choice.message && typeof choice.message.refusal === "string" && choice.message.refusal.trim())),
  ));
}

// Surowe fragmenty są wyłącznie podglądem. Tylko result jest zwalidowanym wynikiem.
export function createChatStream(
  result: { stream: ReadableStream<StreamPart>; output: PromiseLike<unknown> },
  abort: () => void = () => {},
  format: "json" | "text" = "json",
) {
  const reader = result.stream.getReader();
  // Obsłuż odrzucenie od razu, także gdy model odmówi przed walidacją output.
  const output = Promise.resolve(result.output).then(
    value => ({ ok: true as const, value }),
    error => ({ ok: false as const, error }),
  );
  let cancelled = false;
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: ChatEvent) => {
        if (!cancelled) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      };
      let finishReason: string | undefined;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value.type === "raw" && isRefusal(value.rawValue)) {
            emit(generationError("REFUSED")); abort(); return;
          }
          if (value.type === "error") { emit(providerError(value.error, format === "json")); abort(); return; }
          if (value.type === "abort") { emit(generationError("STREAM_INTERRUPTED")); return; }
          if (value.type === "text-delta") emit({ type: "delta", text: value.text ?? "" });
          if (value.type === "finish") finishReason = value.finishReason;
        }
        if (finishReason === "content-filter") { emit(generationError("REFUSED")); return; }
        if (finishReason === "length") { emit(generationError("TRUNCATED")); return; }
        if (!finishReason) { emit(generationError("STREAM_INTERRUPTED")); return; }
        if (finishReason !== "stop") { emit(providerError(null, format === "json")); return; }
        const completed = await output;
        if (!completed.ok) { emit(providerError(completed.error, format === "json")); return; }
        if (format === "text") {
          if (typeof completed.value !== "string" || !completed.value.trim()) {
            emit(providerError(null)); return;
          }
          emit({ type: "text-result", text: completed.value });
          return;
        }
        const parsed = validateAnalysis(completed.value);
        if (!parsed.success) { emit(generationError("INVALID_FORMAT")); return; }
        emit({ type: "result", value: parsed.data });
      } catch {
        emit(generationError("STREAM_INTERRUPTED"));
      } finally {
        if (!cancelled) controller.close();
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }
    },
    cancel() { cancelled = true; abort(); return reader.cancel(); },
  });
}

export function createAnalysisResponse(
  result: Parameters<typeof createChatStream>[0],
  abort: () => void = () => {},
) {
  return new Response(createChatStream(result, abort, "json"), {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export async function* readChatEvents(body: ReadableStream<Uint8Array>) {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) { buffer += decoder.decode(); break; }
      buffer += decoder.decode(value, { stream: true });
      let index: number;
      while ((index = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        if (line.trim()) yield chatEventSchema.parse(JSON.parse(line));
      }
    }
    if (buffer.trim()) throw new Error("Niepełna ramka odpowiedzi.");
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
