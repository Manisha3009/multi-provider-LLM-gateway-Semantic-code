"use client";

import { PROVIDER_STYLE } from "@/lib/analytics/provider-style";
import { formatBucket, formatMs, formatNumber, formatUsd } from "@/lib/utils/format";
import type { CacheStatsResponse } from "@/types";
import { ChartCard } from "./chart-card";
import { CategoryBars, ShareBar, TimeBars, TimeLines } from "./charts";

const OUTCOMES = [
  { key: "exactHits", label: "Exact hits", color: "var(--chart-green)" },
  { key: "semanticHits", label: "Semantic hits", color: "var(--chart-violet)" },
  { key: "misses", label: "Misses", color: "var(--chart-neutral)" },
];
const LATENCY = [
  { key: "hitLatencyMs", label: "Cache hit", color: "var(--chart-violet)" },
  { key: "missLatencyMs", label: "Cache miss", color: "var(--chart-amber)" },
];
const SAVINGS = [{ key: "costAvoidedUsd", label: "Cost avoided", color: "var(--chart-violet)" }];
const NOTHING = "Send a prompt in the playground and it will show up here.";

type Props = { stats: CacheStatsResponse | undefined; className?: string };

function useRows(stats: CacheStatsResponse | undefined) {
  return (stats?.series ?? []).map((s) => ({ ...s, label: formatBucket(s.bucket, stats?.range === "24h") }));
}

export function OutcomesOverTime({ stats, className }: Props) {
  const rows = useRows(stats);
  const any = stats && stats.totals.hits + stats.totals.misses > 0;
  return (
    <ChartCard
      className={className}
      title="Cache performance over time"
      description="Lookups by outcome."
      legend={OUTCOMES}
      loading={!stats}
      empty={any ? null : NOTHING}
      columns={["Time", "Exact hits", "Semantic hits", "Misses"]}
      rows={rows.map((r) => [r.label, r.exactHits, r.semanticHits, r.misses])}
    >
      <TimeBars data={rows} series={OUTCOMES} format={formatNumber} />
    </ChartCard>
  );
}

export function HitsVersusMisses({ stats, className }: Props) {
  const t = stats?.totals;
  const parts = [
    { label: "Exact hits", value: t?.exactHits ?? 0, color: "var(--chart-green)" },
    { label: "Semantic hits", value: t?.semanticHits ?? 0, color: "var(--chart-violet)" },
    { label: "Misses", value: t?.misses ?? 0, color: "var(--chart-neutral)", ink: "var(--foreground)" },
  ];
  return (
    <ChartCard
      className={className}
      title="Hits and misses"
      description="Share of all cache lookups."
      loading={!stats}
      empty={t && t.hits + t.misses > 0 ? null : NOTHING}
      columns={["Outcome", "Lookups"]}
      rows={parts.map((p) => [p.label, p.value])}
    >
      <ShareBar parts={parts} />
    </ChartCard>
  );
}

export function LatencyOverTime({ stats, className }: Props) {
  const rows = useRows(stats);
  return (
    <ChartCard
      className={className}
      title="Response latency"
      description="Average time for a whole request, measured in the gateway."
      legend={LATENCY}
      loading={!stats}
      empty={rows.some((r) => r.hitLatencyMs !== null || r.missLatencyMs !== null) ? null : NOTHING}
      columns={["Time", "Cache hit", "Cache miss"]}
      rows={rows.map((r) => [r.label, formatMs(r.hitLatencyMs), formatMs(r.missLatencyMs)])}
    >
      <TimeLines data={rows} series={LATENCY} format={formatMs} />
    </ChartCard>
  );
}

export function SavingsOverTime({ stats, className }: Props) {
  const rows = useRows(stats);
  return (
    <ChartCard
      className={className}
      title="Estimated cost avoided"
      description="What the cached answers cost when they were first generated."
      loading={!stats}
      empty={stats && stats.totals.costAvoidedUsd > 0 ? null : "Savings appear after the first cache hit on a priced model."}
      columns={["Time", "Estimated cost avoided"]}
      rows={rows.map((r) => [r.label, formatUsd(r.costAvoidedUsd)])}
    >
      <TimeBars data={rows} series={SAVINGS} format={formatUsd} />
    </ChartCard>
  );
}

export function ProviderShare({ stats, className }: Props) {
  const data = (stats?.providers ?? []).map((p) => ({ label: PROVIDER_STYLE[p.provider].name, requests: p.requests, color: PROVIDER_STYLE[p.provider].color }));
  return (
    <ChartCard
      className={className}
      title="Provider usage"
      description="Requests answered per provider, cached answers included."
      loading={!stats}
      empty={data.length ? null : NOTHING}
      columns={["Provider", "Requests"]}
      rows={data.map((d) => [d.label, d.requests])}
    >
      <CategoryBars data={data} series={[{ key: "requests", label: "Requests", color: "var(--chart-violet)" }]} format={formatNumber} />
    </ChartCard>
  );
}
