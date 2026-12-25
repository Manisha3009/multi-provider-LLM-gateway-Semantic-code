"use client";

import { CircleCheck, CircleX, ExternalLink, KeyRound, LoaderCircle, PlugZap, Waypoints } from "lucide-react";
import { useState } from "react";
import { useAccess } from "@/components/layout/access";
import { PageHeader } from "@/components/shared/page-header";
import { ProviderMark } from "@/components/shared/provider-mark";
import { LoadError } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api, useApi } from "@/hooks/use-api";
import { formatDate, formatPrice } from "@/lib/utils/format";
import type { ProviderStatus, ProviderTestResponse, ProvidersResponse } from "@/types";

const code = "rounded bg-muted px-1.5 py-0.5 font-mono text-[13px]";

function ProviderCard({ provider }: { provider: ProviderStatus }) {
  const { run } = useAccess();
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<ProviderTestResponse | null>(null);

  async function test() {
    setTesting(true);
    setResult(null);
    const outcome = await run(
      () => api<ProviderTestResponse>("/api/providers/test", { method: "POST", body: { provider: provider.id } }),
      `${provider.name} check finished`,
    );
    setResult(outcome ?? null);
    setTesting(false);
  }

  return (
    <Card className="flex flex-col">
      <CardHeader className="items-center">
        <h2 className="text-base"><ProviderMark provider={provider.id} /></h2>
        {provider.configured ? <Badge variant="sage"><KeyRound aria-hidden />Configured</Badge> : <Badge>Not configured</Badge>}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        {provider.configured ? (
          <p className="text-sm text-muted-foreground">
            {provider.lastCall
              ? `Last chat call ${provider.lastCall.success ? "succeeded" : `failed (${(provider.lastCall.errorCode ?? "unknown").replace(/^provider_/, "").replaceAll("_", " ")})`} on ${formatDate(provider.lastCall.at)}.`
              : "No chat calls recorded yet."}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Set <code className={code}>{provider.envVar}</code> in <code className={code}>.env.local</code>, or in your Vercel project, then restart or redeploy.
          </p>
        )}
        <table className="mt-4 mb-5 w-full text-sm">
          <thead className="text-left text-[13px] text-muted-foreground">
            <tr><th className="pb-1.5 font-normal">Model</th><th className="pb-1.5 text-right font-normal">In / out per 1M tokens</th></tr>
          </thead>
          <tbody className="divide-y border-y">
            {provider.models.map((m) => (
              <tr key={m.id}>
                <td className="py-2 pr-3"><span className="font-medium">{m.label}</span>{m.label !== m.id && <span className="block text-[13px] break-all text-muted-foreground">{m.id}</span>}</td>
                <td className="py-2 text-right align-top whitespace-nowrap tabular-nums">{m.price ? `${formatPrice(m.price.input)} / ${formatPrice(m.price.output)}` : "Not set"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {result && (
          <p role="status" className={`mb-4 flex gap-2 rounded-lg px-3 py-2 text-sm ${result.ok ? "bg-sage text-sage-ink" : "bg-rose text-rose-ink"}`}>
            {result.ok ? <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0" /> : <CircleX aria-hidden className="mt-0.5 size-4 shrink-0" />}
            {result.message}{result.ok && ` Answered in ${result.latencyMs} ms.`}
          </p>
        )}
        <div className="mt-auto flex flex-wrap gap-2">
          {provider.configured && (
            <Button variant="outline" size="sm" onClick={test} disabled={testing}>
              {testing ? <LoaderCircle className="animate-spin" /> : <PlugZap />}{testing ? "Testing…" : "Test connection"}
            </Button>
          )}
          <Button asChild variant="ghost" size="sm"><a href={provider.keyUrl} target="_blank" rel="noreferrer">{provider.configured ? "Manage keys" : "Get a key"}<ExternalLink /></a></Button>
          <Button asChild variant="ghost" size="sm"><a href={provider.pricingUrl} target="_blank" rel="noreferrer">Pricing<ExternalLink /></a></Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function ProvidersView() {
  const { data, error, mutate } = useApi<ProvidersResponse>("/api/providers");
  return (
    <>
      <PageHeader title="Provider Management" description="Keys are read from environment variables on the server. This page only learns whether a key exists." />
      {error && !data ? (
        <LoadError error={error} onRetry={() => mutate()} />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-5 md:grid-cols-2">
            {data ? data.providers.map((p) => <ProviderCard key={p.id} provider={p} />) : [1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-72 rounded-xl" />)}
          </div>
          {data && (
            <section className={`flex gap-4 rounded-xl p-5 ${data.embedding ? "bg-lavender" : "bg-peach"}`}>
              <Waypoints aria-hidden className="mt-0.5 size-5 shrink-0" />
              <div className="text-sm">
                <h2 className="text-base font-semibold">Embeddings for the semantic cache</h2>
                {data.embedding ? (
                  <p className="mt-1">
                    Prompts are embedded with {data.embedding.model} from {data.embedding.provider === "openai" ? "OpenAI" : "Google"}, at {data.embedding.dimensions} dimensions.
                    Vectors from different embedding models are never compared, so changing this starts semantic matching afresh.
                  </p>
                ) : (
                  <p className="mt-1">
                    No embedding provider is configured. Claude and Groq have no embedding model here, so add an OpenAI or a Google key
                    to match similar prompts. Until then only identical prompts are answered from the cache.
                  </p>
                )}
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
