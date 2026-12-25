"use client";

import { Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { LegendItem } from "./chart-card";

export interface Series extends LegendItem {
  key: string;
}
type Datum = Record<string, unknown>;

const axis = { tickLine: false, axisLine: false, tick: { fill: "var(--muted-foreground)", fontSize: 12 } } as const;
const HEIGHT = 224;

/** Counts get whole-number ticks; money below a dollar needs decimals. */
const fractional = (data: Datum[], series: Series[]) =>
  data.some((d) => series.some((s) => typeof d[s.key] === "number" && !Number.isInteger(d[s.key])));

interface TipProps {
  active?: boolean;
  label?: string | number;
  payload?: readonly { dataKey?: unknown; value?: unknown }[];
  series: Series[];
  format: (n: number) => string;
}

function Tip({ active, payload, label, series, format }: TipProps) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border bg-white px-3 py-2 text-[13px] shadow-lg">
      <p className="font-medium">{label}</p>
      <ul className="mt-1 space-y-0.5">
        {series.map((s) => {
          const value = payload.find((p) => p.dataKey === s.key)?.value;
          return (
            <li key={s.key} className="flex items-center gap-2">
              <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: s.color }} />
              <span className="text-muted-foreground">{s.label}</span>
              <span className="ml-auto pl-4 font-medium tabular-nums">{typeof value === "number" ? format(value) : "–"}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Columns over time, stacked when there is more than one series. */
export function TimeBars({ data, series, format }: { data: Datum[]; series: Series[]; format: (n: number) => string }) {
  return (
    <ResponsiveContainer width="100%" height={HEIGHT}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} accessibilityLayer>
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
        <XAxis dataKey="label" {...axis} minTickGap={18} />
        <YAxis {...axis} width="auto" allowDecimals={fractional(data, series)} tickFormatter={format} tickCount={5} />
        <Tooltip cursor={{ fill: "var(--grey)" }} content={(p) => <Tip {...(p as unknown as TipProps)} series={series} format={format} />} />
        {series.map((s, i) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            stackId="stack"
            fill={s.color}
            stroke="var(--card)"
            strokeWidth={series.length > 1 ? 1.5 : 0}
            maxBarSize={24}
            radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Lines over time. Buckets without data stay empty instead of dropping to zero. */
export function TimeLines({ data, series, format }: { data: Datum[]; series: Series[]; format: (n: number) => string }) {
  return (
    <ResponsiveContainer width="100%" height={HEIGHT}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }} accessibilityLayer>
        <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
        <XAxis dataKey="label" {...axis} minTickGap={18} />
        <YAxis {...axis} width="auto" tickFormatter={format} tickCount={5} />
        <Tooltip cursor={{ stroke: "var(--input)" }} content={(p) => <Tip {...(p as unknown as TipProps)} series={series} format={format} />} />
        {series.map((s) => (
          <Line
            key={s.key}
            dataKey={s.key}
            stroke={s.color}
            strokeWidth={2}
            strokeLinecap="round"
            connectNulls
            dot={{ r: 4, fill: s.color, stroke: "var(--card)", strokeWidth: 2 }}
            activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

/** One horizontal bar per category. A `color` in the data wins over the series colour. */
export function CategoryBars({
  data, series, format,
}: { data: (Datum & { label: string; color?: string })[]; series: Series[]; format: (n: number) => string }) {
  const single = series.length === 1;
  return (
    <ResponsiveContainer width="100%" height={Math.max(120, data.length * 44 + 34)}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: single ? 64 : 16, bottom: 0, left: 0 }} accessibilityLayer>
        <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
        <XAxis type="number" {...axis} allowDecimals={fractional(data, series)} tickFormatter={format} tickCount={4} />
        <YAxis type="category" dataKey="label" {...axis} width={132} tick={{ fill: "var(--foreground)", fontSize: 12 }} />
        <Tooltip cursor={{ fill: "var(--grey)" }} content={(p) => <Tip {...(p as unknown as TipProps)} series={series} format={format} />} />
        {series.map((s, i) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            stackId="stack"
            fill={s.color}
            stroke="var(--card)"
            strokeWidth={single ? 0 : 1.5}
            maxBarSize={18}
            radius={i === series.length - 1 ? [0, 4, 4, 0] : 0}
            isAnimationActive={false}
          >
            {single && data.map((d, n) => <Cell key={n} fill={d.color ?? s.color} />)}
            {single && (
              <LabelList dataKey={s.key} position="right" fontSize={12} fill="var(--foreground)" formatter={(v: unknown) => format(Number(v))} />
            )}
          </Bar>
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

/** One whole split into labelled parts. */
export function ShareBar({ parts }: { parts: (LegendItem & { value: number; ink?: string })[] }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  const shown = parts.filter((p) => p.value > 0);
  const share = (value: number) => `${Math.round((value / total) * 100)}%`;
  return (
    <div className="px-2">
      <div className="flex h-7 gap-0.5" role="img" aria-label={shown.map((p) => `${p.label}: ${p.value} (${share(p.value)})`).join(", ")}>
        {shown.map((p) => (
          <div
            key={p.label}
            title={`${p.label}: ${p.value} (${share(p.value)})`}
            className="flex min-w-1 items-center overflow-hidden rounded text-xs font-medium"
            style={{ flex: `${p.value} 0 0`, background: p.color, color: p.ink ?? "white" }}
          >
            {p.value / total >= 0.12 && <span className="pl-2">{share(p.value)}</span>}
          </div>
        ))}
      </div>
      <dl className="mt-5 divide-y text-sm">
        {parts.map((p) => (
          <div key={p.label} className="flex items-center gap-2 py-2.5">
            <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: p.color }} />
            <dt>{p.label}</dt>
            <dd className="ml-auto font-medium tabular-nums">{p.value.toLocaleString("en-US")}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
