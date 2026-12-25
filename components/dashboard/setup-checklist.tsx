"use client";

import { Check, Circle } from "lucide-react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import type { HealthResponse } from "@/types";

/** Shows what is still missing, and disappears once everything works. */
export function SetupChecklist({ health }: { health: HealthResponse }) {
  const steps = [
    {
      done: health.providersConfigured > 0,
      title: "Add an API key for at least one provider",
      detail: "OpenAI, Claude, Gemini or Groq, as an environment variable.",
      href: "/providers",
      link: "See the variable names",
    },
    {
      done: health.database.state === "ready",
      title: "Connect PostgreSQL with pgvector",
      detail: health.database.message,
      href: "/cache",
      link: "See the steps",
    },
    {
      done: health.embeddingsConfigured,
      title: "Turn on semantic matching",
      detail: "Embeddings need an OpenAI or a Google key. Without one, only identical prompts match.",
      href: "/providers",
      link: "Check embeddings",
    },
  ];
  if (steps.every((s) => s.done)) return null;
  return (
    <Card className="border-transparent bg-peach shadow-none">
      <CardContent>
        <h2 className="font-semibold">Finish setting up</h2>
        <ul className="mt-3 grid gap-4 md:grid-cols-3">
          {steps.map((step) => (
            <li key={step.title} className="flex gap-3">
              {step.done ? (
                <Check aria-label="Done" className="mt-0.5 size-5 shrink-0 rounded-full bg-sage-ink p-1 text-white" strokeWidth={3} />
              ) : (
                <Circle aria-label="To do" className="mt-0.5 size-5 shrink-0 text-peach-ink" />
              )}
              <div className="text-sm">
                <p className="font-medium">{step.title}</p>
                {!step.done && (
                  <p className="mt-0.5 text-peach-ink">
                    {step.detail} <Link href={step.href} className="font-medium underline underline-offset-2">{step.link}</Link>
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
