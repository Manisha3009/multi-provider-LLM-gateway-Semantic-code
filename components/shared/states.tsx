"use client";

import { Database, type LucideIcon, RefreshCw, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ApiError } from "@/hooks/use-api";

export function EmptyState({
  icon: Icon, title, children, action,
}: { icon: LucideIcon; title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="grid size-12 place-items-center rounded-2xl bg-lavender text-plum-ink">
        <Icon aria-hidden className="size-5.5" />
      </span>
      <h3 className="mt-4 font-semibold">{title}</h3>
      {children && <div className="mt-1.5 max-w-md text-sm text-muted-foreground">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export const PlaygroundLink = ({ children = "Open the playground" }: { children?: React.ReactNode }) => (
  <Button asChild><Link href="/playground">{children}</Link></Button>
);

const SETUP: Record<string, { title: string; steps: React.ReactNode[] }> = {
  database_not_configured: {
    title: "Connect a database to use this page",
    steps: [
      <>Create a free PostgreSQL database at <a className="underline" href="https://neon.com" target="_blank" rel="noreferrer">neon.com</a> and copy its pooled connection string.</>,
      <>Paste it into <code>.env.local</code> as <code>DATABASE_URL</code>.</>,
      <>Run <code>npm run db:migrate</code>, then restart the app.</>,
    ],
  },
  database_schema_missing: {
    title: "The database has no tables yet",
    steps: [<>Run <code>npm run db:migrate</code> in the project folder.</>, <>Reload this page.</>],
  },
  database_unreachable: {
    title: "The database is not reachable",
    steps: [
      <>Check that <code>DATABASE_URL</code> is the full string from Neon, password included.</>,
      <>Restart the app after changing <code>.env.local</code>, or redeploy on Vercel.</>,
    ],
  },
};

/** Failed page load: setup steps when setup is the cause, otherwise a retry. */
export function LoadError({ error, onRetry }: { error: ApiError; onRetry: () => void }) {
  const setup = SETUP[error.code];
  return (
    <Card>
      <EmptyState
        icon={setup ? Database : TriangleAlert}
        title={setup?.title ?? "This could not be loaded"}
        action={<Button variant="outline" onClick={onRetry}><RefreshCw />Try again</Button>}
      >
        {setup ? (
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-left [&_code]:rounded [&_code]:bg-muted [&_code]:px-1 [&_code]:font-mono [&_code]:text-[13px]">
            {setup.steps.map((step, i) => <li key={i}>{step}</li>)}
          </ol>
        ) : (
          error.message
        )}
      </EmptyState>
    </Card>
  );
}
