"use client";

import { CircleDollarSign, Percent, Send, Timer } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { HitsVersusMisses, OutcomesOverTime } from "@/components/analytics/cache-charts";
import { PageHeader } from "@/components/shared/page-header";
import { ProviderMark } from "@/components/shared/provider-mark";
import { RangePicker, rangeLabel } from "@/components/shared/range-picker";
import { StatTile } from "@/components/shared/stat-tile";
import { LoadError } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useApi } from "@/hooks/use-api";
import { useTimeZone } from "@/hooks/use-browser-value";
import { formatCompact, formatMs, formatPercent, formatUsd } from "@/lib/utils/format";
import type { AnalyticsRange, AnalyticsResponse, CacheStatsResponse, HealthResponse, ProvidersResponse } from "@/types";
import { RecentRequests } from "./recent-requests";
import { SetupChecklist } from "./setup-checklist";

export function DashboardView() {
  const [range, setRange] = useState<AnalyticsRange>("7d");
  const tz = useTimeZone();
  const query = tz && `?range=${range}&tz=${encodeURIComponent(tz)}`;
  const { data: health } = useApi<HealthResponse>("/api/health");
  const { data: providers } = useApi<ProvidersResponse>("/api/providers");
  const stats = useApi<CacheStatsResponse>(query && `/api/cache/stats${query}`);
  const analytics = useApi<AnalyticsResponse>(query && `/api/analytics${query}`);
  const t = stats.data?.totals;
  const loading = !stats.data;
  const failed = !stats.data && stats.error;

  return (
    <>
      <PageHeader title="Dashboard" description="One gateway for four LLM providers. Repeated questions are answered from the semantic cache.">
        <RangePicker value={range} onChange={setRange} />
        <Button asChild><Link href="/playground">Try a prompt</Link></Button>
      </PageHeader>
      <div className="space-y-5">
        {health && <SetupChecklist health={health} />}
        {failed ? (
          <LoadError error={failed} onRetry={() => stats.mutate()} />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatTile loading={loading} tone="lavender" icon={Percent} label="Cache hit rate" value={formatPercent(t?.hitRate ?? null)} note={`${t?.hits ?? 0} of ${(t?.hits ?? 0) + (t?.misses ?? 0)} lookups`} />
              <StatTile loading={loading} tone="sage" icon={Timer} label="Time saved" value={formatMs(t?.timeSavedMs ?? 0)} note="original call time minus hit time" />
              <StatTile loading={loading} tone="peach" icon={CircleDollarSign} label="Est. cost avoided" value={formatUsd(t?.costAvoidedUsd ?? 0)} note="at configured prices" />
              <StatTile loading={loading} tone="rose" icon={Send} label="Requests" value={formatCompact((t?.hits ?? 0) + (t?.misses ?? 0) + (t?.bypassed ?? 0))} note={rangeLabel(range)} />
            </div>
            <div className="grid gap-5 lg:grid-cols-3">
              <OutcomesOverTime stats={stats.data} className="lg:col-span-2" />
              <HitsVersusMisses stats={stats.data} />
            </div>
          </>
        )}
        <Card>
          <CardHeader>
            <CardTitle>Providers</CardTitle>
            <Button asChild variant="ghost" size="sm" className="-mt-1 -mr-2"><Link href="/providers">Manage</Link></Button>
          </CardHeader>
          <CardContent className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
            {providers
              ? providers.providers.map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-3">
                    <ProviderMark provider={p.id} />
                    {!p.configured ? (
                      <Badge>No key</Badge>
                    ) : p.lastCall && !p.lastCall.success ? (
                      <Badge variant="rose">Last call failed</Badge>
                    ) : (
                      <Badge variant="sage">{p.lastCall ? "Working" : "Key added"}</Badge>
                    )}
                  </div>
                ))
              : [1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-6" />)}
          </CardContent>
        </Card>
        {!failed && <RecentRequests requests={analytics.data?.recent} />}
      </div>
    </>
  );
}
