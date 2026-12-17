import { z } from "zod";

// Przeglądarka dostarcza tylko treść. Instrukcje, role i możliwości ustala serwer.
const analysisRequestSchema = z.object({
  message: z.string().trim().min(1).max(20000),
}).strict();

export function validateAnalysisRequest(value: unknown) {
  return analysisRequestSchema.safeParse(value);
}
