"use client";

import { ChartNoAxesColumn, CircleCheck, CircleDollarSign, Coins, Send } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/shared/page-header";
import { ProviderMark } from "@/components/shared/provider-mark";
import { RangePicker, rangeLabel } from "@/components/shared/range-picker";
import { StatTile } from "@/components/shared/stat-tile";
import { EmptyState, LoadError, PlaygroundLink } from "@/components/shared/states";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useApi } from "@/hooks/use-api";
import { useTimeZone } from "@/hooks/use-browser-value";
import { PROVIDER_STYLE } from "@/lib/analytics/provider-style";
import { formatCompact, formatMs, formatNumber, formatPercent, formatUsd } from "@/lib/utils/format";
import type { AnalyticsRange, AnalyticsResponse } from "@/types";
import { ChartCard } from "./chart-card";
import { CategoryBars } from "./charts";

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const shortModel = (id: string) => id.split("/").at(-1)!;

export function ProviderAnalytics() {
  const [range, setRange] = useState<AnalyticsRange>("7d");
  const tz = useTimeZone();
  const { data, error, mutate } = useApi<AnalyticsResponse>(tz && `/api/analytics?range=${range}&tz=${encodeURIComponent(tz)}`);
  const models = data?.models ?? [];
  const chat = models.filter((m) => m.kind === "chat");
  const calls = sum(chat.map((m) => m.requests));
  const succeeded = sum(chat.map((m) => m.succeeded));
  const tokens = sum(models.map((m) => m.inputTokens + m.outputTokens));
  const loading = !data;
  const rows = chat.map((m) => ({ ...m, label: shortModel(m.model), color: PROVIDER_STYLE[m.provider].color }));
  const timed = rows.flatMap((r) => (r.avgLatencyMs === null ? [] : [{ ...r, avgLatencyMs: r.avgLatencyMs }]));
  const chartProps = { loading, empty: rows.length ? null : "No chat calls in this period." };
  const providerLegend = [...new Set(chat.map((m) => m.provider))].map((p) => ({ label: PROVIDER_STYLE[p].name, color: PROVIDER_STYLE[p].color }));

  return (
    <>
      <PageHeader title="Provider Analytics" description="Calls that really went out to a provider. Cached answers are not counted here.">
        <RangePicker value={range} onChange={setRange} />
      </PageHeader>
      {error && !data ? (
        <LoadError error={error} onRetry={() => mutate()} />
      ) : data && models.length === 0 ? (
        <Card>
          <EmptyState icon={ChartNoAxesColumn} title={`No provider calls in the ${rangeLabel(range)}`} action={<PlaygroundLink />}>
            Every number on this page comes from a real call, so it stays empty until you send a prompt.
          </EmptyState>
        </Card>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile loading={loading} tone="lavender" icon={Send} label="Chat calls" value={formatCompact(calls)} note={rangeLabel(range)} />
            <StatTile loading={loading} tone="sage" icon={CircleCheck} label="Success rate" value={formatPercent(calls ? succeeded / calls : null)} note={`${calls - succeeded} failed`} />
            <StatTile loading={loading} tone="peach" icon={Coins} label="Tokens" value={formatCompact(tokens)} note="input and output" />
            <StatTile loading={loading} tone="rose" icon={CircleDollarSign} label="Est. cost" value={formatUsd(sum(models.map((m) => m.estimatedCostUsd)))} note="embeddings included" />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <ChartCard
              {...chartProps}
              title="Requests"
              description="Successful and failed calls per model."
              legend={[{ label: "Successful", color: "var(--chart-green)" }, { label: "Failed", color: "var(--destructive)" }]}
              columns={["Model", "Successful", "Failed"]}
              rows={rows.map((r) => [r.label, r.succeeded, r.failed])}
            >
              <CategoryBars
                data={rows}
                series={[{ key: "succeeded", label: "Successful", color: "var(--chart-green)" }, { key: "failed", label: "Failed", color: "var(--destructive)" }]}
                format={formatNumber}
              />
            </ChartCard>
            <ChartCard
              loading={loading}
              empty={timed.length ? null : "No successful calls in this period."}
              title="Average response time"
              description="Successful calls, retries included."
              legend={providerLegend}
              columns={["Model", "Average"]}
              rows={timed.map((r) => [r.label, formatMs(r.avgLatencyMs)])}
            >
              <CategoryBars data={timed} series={[{ key: "avgLatencyMs", label: "Average", color: "var(--chart-violet)" }]} format={formatMs} />
            </ChartCard>
            <ChartCard
              {...chartProps}
              title="Token consumption"
              description="Input and output tokens per model."
              legend={[{ label: "Input", color: "var(--chart-violet)" }, { label: "Output", color: "var(--chart-amber)" }]}
              columns={["Model", "Input", "Output"]}
              rows={rows.map((r) => [r.label, formatNumber(r.inputTokens), formatNumber(r.outputTokens)])}
            >
              <CategoryBars
                data={rows}
                series={[{ key: "inputTokens", label: "Input", color: "var(--chart-violet)" }, { key: "outputTokens", label: "Output", color: "var(--chart-amber)" }]}
                format={formatCompact}
              />
            </ChartCard>
            <ChartCard
              {...chartProps}
              title="Estimated cost"
              description="Tokens at the prices configured in Settings."
              legend={providerLegend}
              columns={["Model", "Estimated cost"]}
              rows={rows.map((r) => [r.label, formatUsd(r.estimatedCostUsd)])}
            >
              <CategoryBars data={rows} series={[{ key: "estimatedCostUsd", label: "Estimated cost", color: "var(--chart-violet)" }]} format={formatUsd} />
            </ChartCard>
          </div>
          <Card>
            <CardHeader className="pb-3">
              <div>
                <CardTitle>All models</CardTitle>
                <CardDescription>Embedding calls are listed too, because the cache pays for them.</CardDescription>
              </div>
            </CardHeader>
            {loading ? (
              <div className="space-y-2 p-5 pt-0"><Skeleton className="h-9" /><Skeleton className="h-9" /></div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Provider and model</TableHead>
                    <TableHead>Used for</TableHead>
                    <TableHead numeric>Requests</TableHead>
                    <TableHead numeric>Successful</TableHead>
                    <TableHead numeric>Failed</TableHead>
                    <TableHead numeric>Avg. time</TableHead>
                    <TableHead numeric>Tokens in / out</TableHead>
                    <TableHead numeric>Est. cost</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {models.map((m) => (
                    <TableRow key={`${m.kind}:${m.provider}:${m.model}`}>
                      <TableCell className="min-w-56"><ProviderMark provider={m.provider} model={m.model} /></TableCell>
                      <TableCell>{m.kind === "chat" ? "Chat" : "Embeddings"}</TableCell>
                      <TableCell numeric>{formatNumber(m.requests)}</TableCell>
                      <TableCell numeric>{formatNumber(m.succeeded)}</TableCell>
                      <TableCell numeric>{formatNumber(m.failed)}</TableCell>
                      <TableCell numeric>{formatMs(m.avgLatencyMs)}</TableCell>
                      <TableCell numeric>{formatNumber(m.inputTokens)} / {formatNumber(m.outputTokens)}{m.hasEstimatedUsage && " (est.)"}</TableCell>
                      <TableCell numeric>{formatUsd(m.estimatedCostUsd)}{m.unpricedCalls > 0 && ` + ${m.unpricedCalls} unpriced`}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </div>
      )}
    </>
  );
}
