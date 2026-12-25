"use client";

import { ArrowRightLeft, Check, ChevronRight, Info, Minus, RotateCcw, TriangleAlert, X } from "lucide-react";
import { useEffect, useState } from "react";
import { CacheBadge } from "@/components/shared/cache-badge";
import { CopyButton } from "@/components/shared/copy-button";
import { ProviderMark } from "@/components/shared/provider-mark";
import { SimilarityMeter } from "@/components/shared/similarity-meter";
import { Button } from "@/components/ui/button";
import type { Exchange } from "@/hooks/use-conversation";
import { PROVIDER_STYLE } from "@/lib/analytics/provider-style";
import { formatDate, formatMs, formatNumber, formatPercent, formatUsd } from "@/lib/utils/format";
import type { ChatResponse, TraceStep } from "@/types";
import { Answer } from "./answer";

const STEP_ICON = { done: Check, skipped: Minus, failed: X };

function Trace({ steps }: { steps: TraceStep[] }) {
  return (
    <details className="group">
      <summary className="flex w-fit list-none items-center gap-1 rounded text-[13px] font-medium text-muted-foreground hover:text-foreground">
        <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />
        How this was answered
      </summary>
      <ol className="mt-3 space-y-2.5 border-l pl-4">
        {steps.map((step) => {
          const Icon = STEP_ICON[step.status];
          return (
            <li key={step.id} className="relative flex flex-wrap items-baseline gap-x-2 text-[13px]">
              <span className="absolute top-0.5 -left-[25px] grid size-4 place-items-center rounded-full border bg-white">
                <Icon aria-label={step.status} className={`size-2.5 ${step.status === "failed" ? "text-destructive" : "text-muted-foreground"}`} strokeWidth={3} />
              </span>
              <span className="font-medium">{step.label}</span>
              {step.ms !== null && <span className="text-muted-foreground tabular-nums">{formatMs(step.ms)}</span>}
              <span className="basis-full break-words text-muted-foreground">{step.detail}</span>
            </li>
          );
        })}
      </ol>
    </details>
  );
}

function CacheHitPanel({ response }: { response: ChatResponse }) {
  const { cache } = response;
  const exact = cache.status === "exact_hit";
  return (
    <div className={`rounded-lg p-4 ${exact ? "bg-sage" : "bg-lavender"}`}>
      <p className="text-[13px] text-muted-foreground">{exact ? "Same prompt as" : "Matched cached prompt"}</p>
      <p className="mt-0.5 line-clamp-3 text-sm font-medium break-words">{cache.matchedPrompt}</p>
      {!exact && cache.similarity !== null && (
        <div className="mt-4"><SimilarityMeter similarity={cache.similarity} threshold={cache.threshold} /></div>
      )}
      <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <div><dt className="text-[13px] text-muted-foreground">Est. time saved</dt><dd className="font-medium">{formatMs(cache.timeSavedMs)}</dd></div>
        <div><dt className="text-[13px] text-muted-foreground">Est. cost avoided</dt><dd className="font-medium">{formatUsd(cache.costAvoidedUsd)}</dd></div>
        {cache.cachedAt && <div><dt className="text-[13px] text-muted-foreground">Answer stored</dt><dd className="font-medium">{formatDate(cache.cachedAt)}</dd></div>}
      </dl>
    </div>
  );
}

function Notice({ icon: Icon, children, tone = "bg-peach text-peach-ink" }: { icon: typeof Info; children: React.ReactNode; tone?: string }) {
  return (
    <p className={`flex gap-2 rounded-lg px-3 py-2 text-[13px] ${tone}`}>
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span className="min-w-0 break-words">{children}</span>
    </p>
  );
}

function Waiting({ provider }: { provider: string }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div role="status" className="flex items-center gap-3 text-sm text-muted-foreground">
      <span aria-hidden className="flex gap-1">
        {[0, 1, 2].map((i) => (
          <span key={i} className="size-2 animate-bounce rounded-full bg-ring" style={{ animationDelay: `${i * 130}ms`, animationDuration: "900ms" }} />
        ))}
      </span>
      {seconds < 2 ? "Checking the cache" : `Waiting for ${provider}`}
      {seconds >= 2 && <span aria-hidden className="tabular-nums">{seconds} s</span>}
    </div>
  );
}

export function Message({ exchange, waitingFor, onRetry }: { exchange: Exchange; waitingFor: string; onRetry: () => void }) {
  const { prompt, response, error } = exchange;
  const hit = response?.cache.status === "exact_hit" || response?.cache.status === "semantic_hit";
  return (
    <article className="space-y-4">
      <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-secondary px-4 py-2.5 text-[15px] break-words whitespace-pre-wrap">{prompt}</p>
      {error ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-rose p-4 text-sm text-rose-ink">
          <p className="flex min-w-0 flex-1 gap-2"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /><span className="break-words">{error.message}</span></p>
          <Button variant="outline" size="sm" onClick={onRetry}><RotateCcw />Try again</Button>
        </div>
      ) : !response ? (
        <Waiting provider={waitingFor} />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
            <CacheBadge status={response.cache.status} similarity={response.cache.similarity} />
            <ProviderMark provider={response.provider} model={response.model} />
          </div>
          {response.fallback && (
            <Notice icon={ArrowRightLeft}>
              {PROVIDER_STYLE[response.fallback.from].name} failed, so {PROVIDER_STYLE[response.provider].name} answered instead. {response.fallback.reason}
            </Notice>
          )}
          {hit && !response.fallback && response.requestedProvider !== response.provider && (
            <Notice icon={ArrowRightLeft}>
              You chose {PROVIDER_STYLE[response.requestedProvider].name}. This stored answer came from {PROVIDER_STYLE[response.provider].name}, because
              the cache is set to share answers between models.
            </Notice>
          )}
          <Answer text={response.content} />
          {response.truncated && <Notice icon={Info}>The answer reached the output limit and stops early. It was not cached.</Notice>}
          {hit && <CacheHitPanel response={response} />}
          {response.warnings.map((w) => <Notice key={w} icon={Info}>{w}</Notice>)}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t pt-2 text-[13px] text-muted-foreground">
            <span>{formatMs(response.latencyMs)}</span>
            {hit ? (
              <span>No LLM tokens used</span>
            ) : (
              <span>
                {formatNumber(response.usage.inputTokens)} in, {formatNumber(response.usage.outputTokens)} out tokens
                {response.usage.estimated && " (estimated)"}
              </span>
            )}
            <span>{response.estimatedCostUsd === null ? "No price set" : `Est. cost ${formatUsd(response.estimatedCostUsd)}`}</span>
            <span className="ml-auto"><CopyButton text={response.content} label="Copy response" /></span>
          </div>
          {response.cache.nearest && (
            <p className="text-[13px] text-muted-foreground">
              Closest stored prompt was {formatPercent(response.cache.nearest.similarity)} similar: “{response.cache.nearest.prompt.slice(0, 120)}”. {response.cache.nearest.rejectedBecause}.
            </p>
          )}
          <Trace steps={response.trace} />
        </div>
      )}
    </article>
  );
}
