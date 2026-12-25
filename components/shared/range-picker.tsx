"use client";

import { Segmented } from "@/components/ui/segmented";
import type { AnalyticsRange } from "@/types";

const OPTIONS = [
  { value: "24h", label: "24 hours" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
] as const;

export const rangeLabel = (range: AnalyticsRange) => `last ${OPTIONS.find((o) => o.value === range)!.label}`;

export function RangePicker({ value, onChange }: { value: AnalyticsRange; onChange: (range: AnalyticsRange) => void }) {
  return <Segmented label="Time range" value={value} onChange={onChange} options={OPTIONS} />;
}
