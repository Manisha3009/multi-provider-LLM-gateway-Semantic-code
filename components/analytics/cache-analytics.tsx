"use client";

import { CircleDollarSign, Clock, Database, Layers, Percent, Sparkles, Target, X } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { RangePicker, rangeLabel } from "@/components/shared/range-picker";
import { StatTile } from "@/components/shared/stat-tile";
import { LoadError } from "@/components/shared/states";
import { useApi } from "@/hooks/use-api";
import { useTimeZone } from "@/hooks/use-browser-value";
import { formatCompact, formatMs, formatPercent, formatUsd } from "@/lib/utils/format";
import type { AnalyticsRange, CacheStatsResponse } from "@/types";
import { HitsVersusMisses, LatencyOverTime, OutcomesOverTime, ProviderShare, SavingsOverTime } from "./cache-charts";

export function CacheAnalytics() {
  const [range, setRange] = useState<AnalyticsRange>("7d");
  const tz = useTimeZone();
  const { data, error, mutate } = useApi<CacheStatsResponse>(tz && `/api/cache/stats?range=${range}&tz=${encodeURIComponent(tz)}`);
  const t = data?.totals;
  const loading = !data;
  return (
    <>
      <PageHeader title="Cache Analytics" description="How often the cache answers, how much faster it is, and what that is worth.">
        <RangePicker value={range} onChange={setRange} />
      </PageHeader>
      {error && !data ? (
        <LoadError error={error} onRetry={() => mutate()} />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile loading={loading} tone="lavender" icon={Percent} label="Hit rate" value={formatPercent(t?.hitRate ?? null)} note={rangeLabel(range)} />
            <StatTile loading={loading} tone="sage" icon={Sparkles} label="Cache hits" value={formatCompact(t?.hits ?? 0)} note={`${t?.exactHits ?? 0} exact, ${t?.semanticHits ?? 0} semantic`} />
            <StatTile loading={loading} tone="peach" icon={X} label="Cache misses" value={formatCompact(t?.misses ?? 0)} note={`${t?.bypassed ?? 0} more skipped the cache`} />
            <StatTile loading={loading} tone="rose" icon={CircleDollarSign} label="Est. cost avoided" value={formatUsd(t?.costAvoidedUsd ?? 0)} note={`${formatUsd(t?.embeddingCostUsd ?? 0)} spent on embeddings`} />
            <StatTile loading={loading} icon={Database} label="Cache entries now" value={formatCompact(data?.entries.total ?? 0)} note={`${data?.entries.expired ?? 0} expired`} />
            <StatTile loading={loading} icon={Layers} label="Embeddings stored now" value={formatCompact(data?.entries.embeddings ?? 0)} />
            <StatTile loading={loading} icon={Target} label="Average similarity" value={formatPercent(t?.avgSemanticSimilarity ?? null)} note="semantic hits only" />
            <StatTile loading={loading} icon={Clock} label="Average response time" value={formatMs(t?.avgLatencyMs ?? null)} note={`${formatMs(t?.avgHitLatencyMs ?? null)} on hits, ${formatMs(t?.avgMissLatencyMs ?? null)} on misses`} />
          </div>
          <div className="grid gap-5 lg:grid-cols-3">
            <OutcomesOverTime stats={data} className="lg:col-span-2" />
            <HitsVersusMisses stats={data} />
            <LatencyOverTime stats={data} className="lg:col-span-2" />
            <ProviderShare stats={data} />
            <SavingsOverTime stats={data} className="lg:col-span-2" />
            <aside className="rounded-xl bg-peach p-5 text-sm leading-relaxed text-peach-ink">
              <h2 className="text-base font-semibold text-foreground">How savings are estimated</h2>
              <p className="mt-2">
                Each stored answer keeps the token counts of the call that produced it. A hit counts those tokens at the price
                configured for that model.
              </p>
              <p className="mt-2">
                When a provider reports no usage, tokens are estimated from text length. Prices are list prices you can edit in
                Settings, so these figures are estimates. Your provider invoice is the real charge.
              </p>
            </aside>
          </div>
        </div>
      )}
    </>
  );
}
