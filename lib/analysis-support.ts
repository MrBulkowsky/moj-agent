import { z } from "zod";

const modelListSchema = z.object({
  data: z.array(z.object({ id: z.string(), supported_parameters: z.array(z.string()).optional() })),
});

// Publiczne metadane. Bez klucza API i bez wywoływania modelu.
export async function checkAnalysisSupport(model: string, fetcher: typeof fetch = fetch) {
  try {
    const response = await fetcher("https://openrouter.ai/api/v1/models", {
      signal: AbortSignal.timeout(10000),
      cache: "no-store",
      redirect: "error",
    });
    if (!response.ok) return "unavailable";
    const parsed = modelListSchema.safeParse(await response.json());
    if (!parsed.success) return "unavailable";
    const entry = parsed.data.data.find(item => item.id === model);
    if (!entry) return "unsupported";
    return entry.supported_parameters?.includes("structured_outputs") ? "supported" : "unsupported";
  } catch {
    return "unavailable";
  }
}
