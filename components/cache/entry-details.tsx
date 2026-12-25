"use client";

import { Trash2 } from "lucide-react";
import { CopyButton } from "@/components/shared/copy-button";
import { ProviderMark } from "@/components/shared/provider-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Answer } from "@/components/playground/answer";
import { formatDate, formatMs, formatNumber, formatPercent } from "@/lib/utils/format";
import type { CacheEntry } from "@/types";

export function EntryDetails({ entry, onDelete }: { entry: CacheEntry; onDelete: () => void }) {
  const facts: [string, string][] = [
    ["Hits", formatNumber(entry.hitCount)],
    ["Last hit", entry.lastHitAt ? formatDate(entry.lastHitAt) : "Never"],
    ["Similarity of last hit", formatPercent(entry.similarityScore)],
    ["Stored", formatDate(entry.createdAt)],
    ["Expires", entry.expiresAt ? formatDate(entry.expiresAt) : "Never"],
    ["Original response time", formatMs(entry.latencyMs)],
    ["Original tokens", `${formatNumber(entry.inputTokens)} in, ${formatNumber(entry.outputTokens)} out${entry.usageEstimated ? " (estimated)" : ""}`],
    ["Embedding", entry.embeddingModel ?? "None, exact match only"],
  ];
  return (
    <DialogContent side="right">
      <DialogTitle>Cache entry</DialogTitle>
      <DialogDescription asChild>
        <div className="flex flex-wrap items-center gap-3 text-foreground">
          <ProviderMark provider={entry.provider} model={entry.model} />
          {entry.expired ? <Badge variant="rose">Expired</Badge> : <Badge variant="sage">Active</Badge>}
        </div>
      </DialogDescription>
      <section className="mt-6">
        <h3 className="text-sm font-semibold">Prompt</h3>
        <p className="mt-1.5 text-[15px] break-words whitespace-pre-wrap">{entry.originalPrompt}</p>
        <p className="mt-3 text-[13px] break-words text-muted-foreground">Compared as: <span className="font-mono">{entry.normalizedPrompt}</span></p>
      </section>
      <section className="mt-6">
        <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Response</h3><CopyButton text={entry.response} /></div>
        <div className="mt-1.5 max-h-80 overflow-y-auto rounded-lg border p-4"><Answer text={entry.response} /></div>
      </section>
      <dl className="mt-6 divide-y border-y text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-2"><dt className="text-muted-foreground">{label}</dt><dd className="text-right">{value}</dd></div>
        ))}
      </dl>
      <Button variant="outline" className="mt-6 text-destructive" onClick={onDelete}><Trash2 />Delete entry</Button>
    </DialogContent>
  );
}
