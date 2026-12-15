import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

export const cookieName = "chat_session";
export const lifetime = 60 * 60 * 8;

export function configured() {
  return Boolean(process.env.CHAT_PASSWORD && (process.env.SESSION_SECRET?.length ?? 0) >= 32);
}

function sign(value: string) {
  return createHmac("sha256", process.env.SESSION_SECRET!).update(value).digest("base64url");
}

export function equal(a: string, b: string) {
  const hash = (s: string) => createHmac("sha256", "comparison").update(s).digest();
  return timingSafeEqual(hash(a), hash(b));
}

export function createSession() {
  const expiry = String(Math.floor(Date.now() / 1000) + lifetime);
  return expiry + "." + sign(expiry);
}

export async function hasSession() {
  if (!configured()) return false;
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2 || !/^\d{1,12}$/.test(parts[0])) return false;
  return equal(parts[1], sign(parts[0])) && Number(parts[0]) > Date.now() / 1000;
}

export const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
};

export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}
