import type { Metadata, Viewport } from "next";
import "@fontsource-variable/hanken-grotesk";
import "@fontsource-variable/jetbrains-mono";
import { Toaster } from "sonner";
import { AppShell } from "@/components/layout/app-shell";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LLM Gateway", template: "%s · LLM Gateway" },
  description: "One API for OpenAI, Claude, Gemini and Groq, with a semantic cache in front of it.",
  robots: { index: false },
};
export const viewport: Viewport = { themeColor: "#FFFDF7" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AppShell>{children}</AppShell>
        <Toaster position="top-right" toastOptions={{ style: { fontFamily: "inherit", borderColor: "var(--border)" } }} />
      </body>
    </html>
  );
}
