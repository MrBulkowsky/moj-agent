import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Mój chatbot" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pl">
      <body>{children}</body>
    </html>
  );
}
