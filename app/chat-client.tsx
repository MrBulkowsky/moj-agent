"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type Message = { role: "user" | "assistant"; content: string };

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const log = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = input.trim();
    if (busy || !content) return;

    const history: Message[] = [...messages, { role: "user", content }];
    setBusy(true);
    setError("");
    setMessages(history);
    setInput("");
    let failure = "Nie udało się odebrać odpowiedzi. Sprawdź połączenie, klucz i nazwę modelu.";
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });
      if (response.status === 503) {
        failure = "Uzupełnij OPENROUTER_API_KEY i OPENROUTER_MODEL w .env.local.";
      }
      if ([401, 403, 429, 502].includes(response.status)) {
        failure = response.status === 401 ? "Zaloguj się ponownie." :
          response.status === 403 ? "Żądanie zostało odrzucone." : await response.text();
      }
      if (!response.ok || !response.body) throw new Error();

      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let answer = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += value;
        setMessages([...history, { role: "assistant", content: answer }]);
      }
      if (!answer.trim()) throw new Error();
    } catch {
      setError(failure);
      setMessages(messages);
      setInput(content);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main
      className="flex h-dvh items-center justify-center bg-slate-950 bg-cover bg-center bg-no-repeat p-3 text-slate-900 sm:p-8"
      style={{ backgroundImage: "linear-gradient(rgba(2, 6, 23, 0.25), rgba(2, 6, 23, 0.25)), url('/cyberpunk-office.webp')" }}
    >
      <section className="flex h-full max-h-[720px] w-full max-w-2xl flex-col rounded-3xl border border-slate-700 bg-white shadow-sm">
        <header className="flex items-center justify-between rounded-t-3xl bg-slate-800 p-6 text-white">
          <h1 className="text-2xl font-bold">Mój chatbot</h1>
          <button type="button" className="rounded-lg px-3 py-2 text-slate-100 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-white" onClick={async () => {
            try {
              const response = await fetch("/api/session", { method: "DELETE" });
              if (!response.ok) throw new Error();
              window.location.reload();
            } catch {
              setError("Nie udało się wylogować. Spróbuj ponownie.");
            }
          }}>Wyjdź</button>
        </header>
        <div ref={log} role="log" aria-label="Rozmowa" className="flex-1 space-y-3 overflow-y-auto bg-slate-900 p-5 text-slate-100">
          {messages.map(({ role, content }, index) => (
            <p key={index} className={`w-fit max-w-4/5 rounded-2xl px-4 py-2 whitespace-pre-wrap wrap-anywhere ${role === "user" ? "ml-auto bg-indigo-700 text-white" : "bg-slate-800"}`}>
              {content}
            </p>
          ))}
        </div>
        {busy && <p role="status" className="px-5 pb-3 text-slate-600">Model odpowiada…</p>}
        {error && <p role="alert" className="px-5 pb-3 text-red-700">{error}</p>}
        <form className="flex gap-2 border-t border-slate-200 p-4" onSubmit={send}>
          <input value={input} onChange={(e) => setInput(e.target.value)} readOnly={busy}
            aria-label="Wiadomość" placeholder="Napisz wiadomość…" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 outline-indigo-600" />
          <button type="submit" disabled={busy || !input.trim()} className="cursor-pointer rounded-xl bg-indigo-600 px-5 py-3 font-semibold text-white hover:bg-indigo-700 disabled:cursor-default disabled:opacity-50">
            Wyślij
          </button>
        </form>
      </section>
    </main>
  );
}
