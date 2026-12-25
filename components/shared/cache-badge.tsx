import { CircleSlash2, Equal, Sparkles, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatPercent } from "@/lib/utils/format";
import type { CacheStatus } from "@/types";

export function CacheBadge({ status, similarity }: { status: CacheStatus; similarity?: number | null }) {
  switch (status) {
    case "exact_hit":
      return <Badge variant="sage"><Equal aria-hidden />CACHE HIT · exact</Badge>;
    case "semantic_hit":
      return (
        <Badge variant="lavender">
          <Sparkles aria-hidden />CACHE HIT · semantic{similarity != null && ` ${formatPercent(similarity)}`}
        </Badge>
      );
    case "miss":
      return <Badge variant="peach"><X aria-hidden />CACHE MISS</Badge>;
    case "bypass":
      return <Badge><CircleSlash2 aria-hidden />CACHE SKIPPED</Badge>;
  }
}
