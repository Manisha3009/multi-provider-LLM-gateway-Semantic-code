import type { AnalyticsRange } from "@/types";

export interface Bucket {
  start: Date;
  end: Date;
  /** Wall-clock start in the viewer's zone, such as 2026-12-25T00:00. */
  label: string;
}

const HOUR = 3_600_000;

/** Zone offset in ms at an instant: local wall clock minus UTC. */
function offsetAt(instant: number, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(instant);
  const get = (type: string) => Number(parts.find((p) => p.type === type)!.value);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) - Math.floor(instant / 1000) * 1000;
}

/** UTC instant of a wall-clock time. The second pass corrects for a clock change in between. */
function toInstant(wall: number, tz: string): number {
  const guess = wall - offsetAt(wall, tz);
  return wall - offsetAt(guess, tz);
}

/**
 * Hour or day buckets ending with the current one. They are computed here, not
 * in SQL, because databases disagree on zone names: browsers in India report
 * "Asia/Calcutta", which some PostgreSQL builds do not know.
 */
export function buckets(range: AnalyticsRange, tz: string, now = Date.now()): Bucket[] {
  const label = (wall: number) => new Date(wall).toISOString().slice(0, 16);
  if (range === "24h") {
    const offset = offsetAt(now, tz);
    const current = Math.floor((now + offset) / HOUR) * HOUR - offset;
    return Array.from({ length: 24 }, (_, i) => {
      const start = current - (23 - i) * HOUR;
      return { start: new Date(start), end: new Date(start + HOUR), label: label(start + offsetAt(start, tz)) };
    });
  }
  const count = range === "7d" ? 7 : 30;
  const today = new Date(now + offsetAt(now, tz));
  return Array.from({ length: count }, (_, i) => {
    const day = (shift: number) => Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - (count - 1 - i) + shift);
    return { start: new Date(toInstant(day(0), tz)), end: new Date(toInstant(day(1), tz)), label: label(day(0)) };
  });
}
