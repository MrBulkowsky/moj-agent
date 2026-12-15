import { cookies } from "next/headers";
import { configured, cookieName, cookieOptions, createSession, equal, lifetime, sameOrigin } from "@/lib/session";

// Limit lokalny dla pojedynczej instancji. Hosting wymaga dodatkowego limitu na brzegu sieci.
const attempts = new Map<string, { count: number; until: number }>();
const windowMs = 60_000;

export async function POST(request: Request) {
  if (!sameOrigin(request)) return new Response("Niedozwolone żądanie.", { status: 403 });
  if (!configured()) return new Response("Brak konfiguracji hasła lub sesji.", { status: 503 });
  const now = Date.now();
  for (const [key, entry] of attempts) if (entry.until <= now) attempts.delete(key);
  // Jeden limit instancji, bez zaufania nagłówkom IP od klienta.
  const entry = attempts.get("login") ?? { count: 0, until: now + windowMs };
  if (entry.count >= 10) return new Response("Za dużo prób. Spróbuj za minutę.", { status: 429 });
  entry.count++;
  attempts.set("login", entry);
  const body = await request.json().catch(() => null);
  if (typeof body?.password !== "string" || body.password.length > 1024 ||
      !equal(body.password, process.env.CHAT_PASSWORD!)) {
    return new Response("Nieprawidłowe hasło.", { status: 401 });
  }
  attempts.delete("login");
  (await cookies()).set(cookieName, createSession(), { ...cookieOptions, maxAge: lifetime });
  return new Response(null, { status: 204 });
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) return new Response("Niedozwolone żądanie.", { status: 403 });
  (await cookies()).set(cookieName, "", { ...cookieOptions, maxAge: 0 });
  return new Response(null, { status: 204 });
}
