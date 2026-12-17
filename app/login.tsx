"use client";

import { useState, type FormEvent } from "react";

export default function Login() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const password = String(new FormData(event.currentTarget).get("password") ?? "");
    if (!password) {
      setError("Wpisz hasło.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        setError(response.status === 401 ? "Nieprawidłowe hasło." :
          response.status === 429 ? "Za dużo prób. Spróbuj za minutę." :
          "Nie można zalogować. Sprawdź konfigurację serwera.");
        return;
      }
      window.location.reload();
    } catch {
      setError("Błąd połączenia.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-100 p-4 text-slate-900">
      <form action="/api/session" method="post" onSubmit={login} className="flex w-full max-w-sm flex-col gap-4 rounded-2xl bg-white p-6 shadow">
        <h1 className="text-2xl font-bold">Wpisz hasło</h1>
        <input type="password" name="password" required autoComplete="current-password" aria-label="Hasło"
          readOnly={busy} className="rounded border border-slate-300 p-3" />
        <button type="submit" disabled={busy} className="rounded bg-indigo-600 p-3 text-white disabled:opacity-50">
          {busy ? "Logowanie…" : "Wejdź"}
        </button>
        {error && <p role="alert" className="text-red-700">{error}</p>}
      </form>
    </main>
  );
}
