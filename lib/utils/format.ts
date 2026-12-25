const NONE = "–";

export const formatNumber = (n: number) => new Intl.NumberFormat("en-US").format(n);

export const formatCompact = (n: number) =>
  n < 10_000 ? formatNumber(Math.round(n)) : new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n);

/** Gateway calls often cost fractions of a cent, so small amounts keep more digits. */
export function formatUsd(n: number | null): string {
  if (n === null) return NONE;
  if (n === 0) return "$0";
  if (n < 0.000001) return "<$0.000001";
  if (n >= 1) return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return `$${Number(n.toPrecision(2)).toFixed(6).replace(/0+$/, "")}`;
}

/** A price per million tokens, always with cents. */
export const formatPrice = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;

export function formatMs(ms: number | null): string {
  if (ms === null) return NONE;
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`;
  return `${(ms / 60_000).toFixed(1)} min`;
}

/** Rounds down, so 89.96% never reads as the 90.0% it did not reach. */
export const formatPercent = (ratio: number | null) => (ratio === null ? NONE : `${(Math.floor(ratio * 1000 + 1e-6) / 10).toFixed(1)}%`);

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Buckets arrive as wall-clock times in the viewer's zone, so they are printed as they are. */
export function formatBucket(bucket: string, hourly: boolean): string {
  const date = new Date(`${bucket}:00Z`);
  return date.toLocaleString(undefined, hourly ? { hour: "numeric", timeZone: "UTC" } : { day: "numeric", month: "short", timeZone: "UTC" });
}

export function formatDuration(seconds: number): string {
  if (seconds === 0) return "never expires";
  for (const [size, unit] of [[86_400, "day"], [3_600, "hour"], [60, "minute"]] as const) {
    if (seconds >= size && seconds % size === 0) return `${seconds / size} ${unit}${seconds === size ? "" : "s"}`;
  }
  return `${seconds} seconds`;
}
