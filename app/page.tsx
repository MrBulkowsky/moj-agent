import { Suspense } from "react";
import { connection } from "next/server";
import { hasSession } from "@/lib/session";
import Chat from "./chat-client";
import Login from "./login";

async function SessionPage() {
  await connection();
  return (await hasSession()) ? <Chat /> : <Login />;
}

export default function Home() {
  return <Suspense fallback={<p>Ładowanie…</p>}><SessionPage /></Suspense>;
}
