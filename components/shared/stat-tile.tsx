import type { LucideIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils/cn";

const TONES = {
  lavender: "bg-lavender text-plum-ink",
  sage: "bg-sage text-sage-ink",
  peach: "bg-peach text-peach-ink",
  rose: "bg-rose text-rose-ink",
  plain: "border bg-card text-muted-foreground shadow-card",
};

export function StatTile({
  label, value, note, icon: Icon, tone = "plain", loading,
}: {
  label: string;
  value: string;
  note?: string;
  icon?: LucideIcon;
  tone?: keyof typeof TONES;
  loading?: boolean;
}) {
  return (
    <div className={cn("flex min-w-0 flex-col rounded-xl p-4", TONES[tone])}>
      <div className="flex items-start justify-between gap-2 text-[13px] font-medium">
        <span>{label}</span>
        {Icon && <Icon aria-hidden className="mt-0.5 size-4 shrink-0 opacity-70" />}
      </div>
      {loading ? (
        <Skeleton className="mt-2 h-8 w-24 bg-black/8" />
      ) : (
        <p className="mt-1.5 text-[26px] leading-8 font-semibold tracking-[-0.01em] text-foreground">{value}</p>
      )}
      {note && <p className="mt-1 text-[13px] leading-snug">{note}</p>}
    </div>
  );
}
