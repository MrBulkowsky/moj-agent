"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { chatEventSchema, readChatEvents, type ChatOutput } from "@/lib/chat-output";

const categories = { sales: "Oferta i cena", support: "Pomoc techniczna", billing: "Płatność lub zwrot", unknown: "Nierozpoznana sprawa" };

export default function StudioAnalysis() {
  const [message, setMessage] = useState("");
  const [result, setResult] = useState<ChatOutput | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !message.trim()) return;
    setResult(null);
    setError("");
    setBusy(true);
    const abort = new AbortController();
    controller.current = abort;
    let failure = "Nie udało się przeprowadzić analizy. Spróbuj ponownie.";
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: message.trim() }),
        signal: abort.signal,
      });
      if (!response.ok) {
        const parsed = chatEventSchema.safeParse(await response.json().catch(() => null));
        if (parsed.success && parsed.data.type === "error") failure = parsed.data.message;
        throw new Error();
      }
      if (!response.body) throw new Error();
      let completed: ChatOutput | undefined;
      for await (const event of readChatEvents(response.body)) {
        if (completed) throw new Error("Nieoczekiwane dane po wyniku.");
        if (event.type === "error") { failure = event.message; throw new Error(); }
        if (event.type === "text-result") throw new Error("Analiza wymaga obiektu.");
        if (event.type === "result") completed = event.value;
      }
      if (!completed) {
        failure = "Odpowiedź została przerwana lub nie zawiera poprawnego wyniku analizy.";
        throw new Error();
      }
      if (!abort.signal.aborted) setResult(completed);
    } catch {
      if (!abort.signal.aborted) setError(failure);
    } finally {
      if (!abort.signal.aborted) setBusy(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto rounded-b-3xl bg-slate-900 p-5 text-slate-100">
      <form onSubmit={analyze} className="flex flex-col gap-3">
        <label htmlFor="client-message" className="font-semibold">Wiadomość klienta</label>
        <textarea id="client-message" value={message} onChange={event => {
          setMessage(event.target.value);
          setResult(null);
          setError("");
        }} disabled={busy} maxLength={20000} required rows={4}
          placeholder="Wklej wiadomość do analizy…" className="rounded-xl border border-slate-600 bg-slate-800 p-3 text-white" />
        <button type="submit" disabled={busy || !message.trim()} className="self-start rounded-xl bg-indigo-600 px-5 py-3 font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
          {busy ? "Analizuję…" : "Analizuj wiadomość"}
        </button>
      </form>
      <p className="text-sm text-slate-400">Każdy wynik jest szkicem. Analiza nie wysyła wiadomości i nie wykonuje działań za pracownika.</p>
      {busy && <p role="status">Odbieram i sprawdzam odpowiedź…</p>}
      {error && <p role="alert" className="rounded-xl border border-red-500/50 bg-red-950 p-4 text-red-100">{error}</p>}
      {result && <section aria-label="Wynik analizy" className="space-y-4 rounded-2xl border border-slate-600 bg-slate-800 p-5">
        <h2 className="text-lg font-semibold">Wynik analizy — szkic</h2>
        <dl className="space-y-3">
          <div><dt className="text-sm text-slate-400">Kategoria</dt><dd>{categories[result.category]} ({result.category})</dd></div>
          <div><dt className="text-sm text-slate-400">Priorytet</dt><dd>{result.priority === "high" ? "Wysoki (high)" : "Normalny (normal)"}</dd></div>
          <div><dt className="text-sm text-slate-400">Szkic odpowiedzi</dt><dd className="whitespace-pre-wrap wrap-anywhere">{result.draft || "Pusty szkic."}</dd></div>
          <div><dt className="text-sm text-slate-400">Sprawdzenie przez pracownika</dt><dd>{result.needs_review ? "Wymagane" : "Nie wymaga dodatkowych ustaleń — nadal jest szkicem"}</dd></div>
        </dl>
      </section>}
    </div>
  );
}
