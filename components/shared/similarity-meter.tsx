import { formatPercent } from "@/lib/utils/format";

const FLOOR = 0.5;
const position = (score: number) => `${Math.min(100, Math.max(0, ((score - FLOOR) / (1 - FLOOR)) * 100))}%`;

/** A similarity score against the threshold it had to reach, on a 50% to 100% scale. */
export function SimilarityMeter({ similarity, threshold }: { similarity: number; threshold: number }) {
  const passed = similarity >= threshold;
  return (
    <div role="img" aria-label={`Similarity ${formatPercent(similarity)}, threshold ${formatPercent(threshold)}`}>
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-semibold">{formatPercent(similarity)} similar</span>
        <span className="text-[13px] text-muted-foreground">threshold {formatPercent(threshold)}</span>
      </div>
      <div className="relative mt-2 h-2 rounded-full bg-black/8">
        <div
          className="h-full rounded-full"
          style={{ width: position(similarity), background: passed ? "var(--chart-violet)" : "var(--chart-amber)" }}
        />
        <div className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded bg-foreground" style={{ left: position(threshold) }} />
      </div>
      <div className="mt-1 flex justify-between text-xs text-muted-foreground"><span>50% or less</span><span>100%</span></div>
    </div>
  );
}
