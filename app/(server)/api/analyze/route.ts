import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { Output, streamText } from "ai";
import { hasSession, sameOrigin } from "@/lib/session";
import { analysisInstructions } from "@/lib/analysis-instructions";
import { checkAnalysisSupport } from "@/lib/analysis-support";
import { validateAnalysisRequest } from "@/lib/analysis-request";
import { chatOutputSchema, createAnalysisResponse, providerError } from "@/lib/chat-output";

export async function POST(request: Request) {
  const fail = (status: number, code: string, message: string) =>
    Response.json({ type: "error", code, message }, { status, headers: { "Cache-Control": "no-store" } });
  if (!(await hasSession())) return fail(401, "UNAUTHORIZED", "Zaloguj się ponownie.");
  if (!sameOrigin(request)) return fail(403, "UNAUTHORIZED", "Niedozwolone żądanie.");
  const parsed = validateAnalysisRequest(await request.json().catch(() => null));
  if (!parsed.success) {
    return fail(400, "BAD_REQUEST", "Prześlij wyłącznie pole message z wiadomością klienta, od 1 do 20 000 znaków.");
  }
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  const model = process.env.OPENROUTER_MODEL?.trim();
  if (!apiKey || !model) return fail(503, "CONFIG_MISSING", "Uzupełnij OPENROUTER_API_KEY i OPENROUTER_MODEL w konfiguracji serwera.");
  const support = await checkAnalysisSupport(model);
  if (support === "unavailable") {
    return fail(503, "CAPABILITY_CHECK_FAILED", "Nie udało się sprawdzić obsługi analizy w OpenRouter. Spróbuj później. Nie wywołano modelu.");
  }
  if (support === "unsupported") {
    return fail(422, "UNSUPPORTED_MODEL", "Model w OPENROUTER_MODEL nie jest oznaczony jako obsługujący structured_outputs. Wybierz zgodny model w konfiguracji serwera i wykonaj ponowne wdrożenie. Nie zmieniono modelu ani nie wykonano analizy.");
  }
  try {
    const openrouter = createOpenRouter({ apiKey });
    const abort = new AbortController();
    const result = streamText({
      model: openrouter(model, { structuredOutputs: { strict: true }, provider: { require_parameters: true } }),
      instructions: analysisInstructions,
      messages: [{ role: "user", content: parsed.data.message }],
      output: Output.object({ schema: chatOutputSchema, name: "studio_nova_analysis" }),
      maxOutputTokens: 1200,
      include: { rawChunks: true },
      abortSignal: AbortSignal.any([request.signal, abort.signal, AbortSignal.timeout(60000)]),
      maxRetries: 0,
      onError: () => {},
    });
    return createAnalysisResponse(result, () => abort.abort());
  } catch (error) {
    return Response.json(providerError(error, true), { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
