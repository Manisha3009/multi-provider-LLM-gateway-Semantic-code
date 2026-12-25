import { PROVIDER_STYLE } from "@/lib/analytics/provider-style";
import type { ProviderId } from "@/types";

export function ProviderMark({ provider, model }: { provider: ProviderId; model?: string }) {
  const { name, color } = PROVIDER_STYLE[provider];
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: color }} />
      <span className="min-w-0">
        <span className="font-medium">{name}</span>
        {model && <span className="ml-1.5 text-[13px] break-all text-muted-foreground">{model}</span>}
      </span>
    </span>
  );
}
