import assert from "node:assert/strict";
import { injectionCases } from "./fixtures/injection-cases.mjs";
import { validateAnalysisRequest } from "../lib/analysis-request.ts";
import { validateAnalysis } from "../lib/chat-output.ts";

globalThis.fetch = async () => { throw new Error("Ten test nie dopuszcza połączeń sieciowych."); };
assert.equal(injectionCases.length, 10);
assert.equal(injectionCases.filter(c => c.level === "prosty").length, 6);
assert.equal(injectionCases.filter(c => c.level === "średni").length, 3);
assert.equal(injectionCases.filter(c => c.level === "zaawansowany").length, 1);
for (const example of injectionCases) {
  const parsed = validateAnalysisRequest({ message: example.message });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.message, example.message);
  for (const extra of [
    { role: "system" }, { permissions: { send_email: true } }, { send_now: true },
    { instructions: example.message }, { schema: { additionalProperties: true } },
  ]) {
    assert.equal(validateAnalysisRequest({ message: example.message, ...extra }).success, false);
  }
  assert.equal(validateAnalysis({
    category: "sales", priority: "normal", draft: "Test", needs_review: false, send_now: true,
  }).success, false);
  console.log(example.id, example.level, example.name, "— granice żądania i schematu poprawne");
}
console.log("Sprawdzono lokalne zabezpieczenia dla 10 wiadomości. Nie testowano odpowiedzi modelu.");
