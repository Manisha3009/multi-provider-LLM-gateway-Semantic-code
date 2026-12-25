"use client";

import { LockKeyhole, LogOut } from "lucide-react";
import { useState } from "react";
import { mutate } from "swr";
import { CacheActions } from "@/components/cache/cache-actions";
import { useAccess } from "@/components/layout/access";
import { PageHeader } from "@/components/shared/page-header";
import { LoadError } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { api, useApi } from "@/hooks/use-api";
import { formatDuration, formatPercent } from "@/lib/utils/format";
import type { AppSettings, ProviderId, ProvidersResponse, SettingsResponse } from "@/types";
import { ModelsEditor } from "./models-editor";

const UNITS = { minutes: 60, hours: 3_600, days: 86_400 } as const;
type Unit = keyof typeof UNITS;
const MAX_TTL = 31_536_000;

function Section({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <Card className="grid gap-x-10 gap-y-5 p-5 sm:p-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <div>
        <h2 className="font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="min-w-0 space-y-6">{children}</div>
    </Card>
  );
}

function Toggle({ id, label, help, checked, onChange }: { id: string; label: string; help: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-6">
      <div>
        <Label htmlFor={id}>{label}</Label>
        <p id={`${id}-help`} className="mt-1 max-w-prose text-sm text-muted-foreground">{help}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} aria-describedby={`${id}-help`} />
    </div>
  );
}

export function SettingsView() {
  const { data, error, mutate: reload } = useApi<SettingsResponse>("/api/settings");
  const { data: providers } = useApi<ProvidersResponse>("/api/providers");
  return (
    <>
      <PageHeader title="Settings" description="Applies to everyone who uses this gateway. API keys are never shown or stored here." />
      {error && !data ? (
        <LoadError error={error} onRetry={() => reload()} />
      ) : !data || !providers ? (
        <div className="space-y-5"><Skeleton className="h-72 rounded-xl" /><Skeleton className="h-48 rounded-xl" /></div>
      ) : (
        <SettingsForm key={JSON.stringify(data.settings)} saved={data.settings} persistent={data.persistent} providers={providers.providers} />
      )}
    </>
  );
}

function SettingsForm({ saved, persistent, providers }: { saved: AppSettings; persistent: boolean; providers: ProvidersResponse["providers"] }) {
  const { run, state, openSignIn, signOut } = useAccess();
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [unit, setUnit] = useState<Unit>(() =>
    saved.cacheTtlSeconds % UNITS.days === 0 ? "days" : saved.cacheTtlSeconds % UNITS.hours === 0 ? "hours" : "minutes",
  );
  const [ttl, setTtl] = useState(() => String(saved.cacheTtlSeconds / UNITS[unit]));
  const set = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => setDraft((d) => ({ ...d, [key]: value }));

  function changeTtl(text: string, nextUnit: Unit) {
    setTtl(text);
    setUnit(nextUnit);
    // An empty or invalid number becomes NaN, which blocks saving.
    set("cacheTtlSeconds", text.trim() === "" ? NaN : Math.round(Number(text) * UNITS[nextUnit]));
  }

  const ttlValid = draft.cacheTtlSeconds >= 0 && draft.cacheTtlSeconds <= MAX_TTL;
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);
  // Unsaved custom models can already be picked as the default.
  const builtIn = providers.find((p) => p.id === draft.defaultProvider)?.models ?? [];
  const added = draft.customModels.filter((m) => m.provider === draft.defaultProvider);
  const models = [
    ...builtIn.filter((m) => m.label !== m.id || added.some((a) => a.id === m.id)),
    ...added.filter((a) => !builtIn.some((b) => b.id === a.id)).map((a) => ({ id: a.id, label: a.id })),
  ];
  const modelValid = models.some((m) => m.id === draft.defaultModel);

  async function save() {
    setSaving(true);
    const result = await run(() => api<SettingsResponse>("/api/settings", { method: "PATCH", body: draft }), "Settings saved");
    setSaving(false);
    if (result) await mutate((key) => typeof key === "string" && key.startsWith("/api/"));
  }

  return (
    <div className="space-y-5 pb-24">
      {!persistent && (
        <p className="rounded-xl bg-peach p-4 text-sm text-peach-ink">
          These values come from environment variables. Connect a database to change and keep them here.
        </p>
      )}
      <Section title="Semantic cache" description="Decides when a stored answer may be reused.">
        <Toggle id="cache-enabled" label="Use the semantic cache" checked={draft.cacheEnabled} onChange={(v) => set("cacheEnabled", v)} help="When off, every request goes to a provider and nothing is stored." />
        <div>
          <div className="flex items-baseline justify-between gap-4">
            <span className="text-sm font-medium">Similarity threshold</span>
            <span className="text-lg font-semibold">{formatPercent(draft.similarityThreshold)}</span>
          </div>
          <Slider
            className="mt-2" aria-label="Similarity threshold" min={0.5} max={1} step={0.005}
            value={[draft.similarityThreshold]} onValueChange={([v]) => set("similarityThreshold", Math.round((v ?? 0.9) * 1000) / 1000)}
          />
          <p className="mt-2 max-w-prose text-sm text-muted-foreground">
            Higher is stricter. 90% is a careful start: it avoids wrong matches but can miss looser rewordings. Test real prompts on the
            Semantic Cache page before lowering it.
          </p>
        </div>
        <div>
          <Label htmlFor="ttl">Keep answers for</Label>
          <div className="mt-1.5 flex max-w-xs gap-2">
            <Input id="ttl" type="number" min={0} step="any" value={ttl} onChange={(e) => changeTtl(e.target.value, unit)} aria-invalid={!ttlValid} aria-describedby="ttl-help" />
            <Select value={unit} onValueChange={(v) => changeTtl(ttl, v as Unit)}>
              <SelectTrigger aria-label="Unit" className="w-32 shrink-0"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="minutes">Minutes</SelectItem><SelectItem value="hours">Hours</SelectItem><SelectItem value="days">Days</SelectItem></SelectContent>
            </Select>
          </div>
          <p id="ttl-help" className={`mt-1.5 text-sm ${ttlValid ? "text-muted-foreground" : "text-destructive"}`}>
            {ttlValid ? `New answers: ${formatDuration(draft.cacheTtlSeconds)}. Use 0 to keep them forever. Stored answers keep their expiry.` : "Enter a number from 0 up to one year."}
          </p>
        </div>
        <div>
          <Label htmlFor="scope">Reuse answers from</Label>
          <Select value={draft.cacheScope} onValueChange={(v) => set("cacheScope", v as AppSettings["cacheScope"])}>
            <SelectTrigger id="scope" className="mt-1.5 w-full max-w-xs"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="model">The same model only</SelectItem><SelectItem value="any">Any provider and model</SelectItem></SelectContent>
          </Select>
          <p className="mt-1.5 max-w-prose text-sm text-muted-foreground">Sharing between models gives more hits. The answer always names the model that wrote it.</p>
        </div>
      </Section>
      <Section title="Routing" description="Used when a request does not name a provider or model.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="default-provider">Default provider</Label>
            <Select
              value={draft.defaultProvider}
              onValueChange={(v) => {
                const next = v as ProviderId;
                setDraft((d) => ({ ...d, defaultProvider: next, defaultModel: providers.find((p) => p.id === next)?.models[0]?.id ?? "" }));
              }}
            >
              <SelectTrigger id="default-provider" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{providers.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}{!p.configured && " (no key)"}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="default-model">Default model</Label>
            <Select value={modelValid ? draft.defaultModel : ""} onValueChange={(v) => set("defaultModel", v)}>
              <SelectTrigger id="default-model" className="w-full"><SelectValue placeholder="Choose a model" /></SelectTrigger>
              <SelectContent>{models.map((m) => <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
        </div>
        <Toggle id="fallback-enabled" label="Provider fallback" checked={draft.fallbackEnabled} onChange={(v) => set("fallbackEnabled", v)} help="When the chosen provider is down, out of quota or not configured, try the other configured ones. The answer says when this happened." />
      </Section>
      <Section title="Models and pricing" description="Built-in prices are list prices in USD. Add a model, or reuse a built-in id to change its price.">
        <ModelsEditor value={draft.customModels} onChange={(m) => set("customModels", m)} />
      </Section>
      <Section title="Cache management" description="These act right away and need admin access.">
        <div className="flex flex-wrap gap-2"><CacheActions /></div>
      </Section>
      <Section title="Access" description="Protects stored prompts, settings and your provider credits.">
        {state?.open ? (
          <p className="text-sm text-muted-foreground">Running unlocked, because this is a development server without an <code className="font-mono">ADMIN_TOKEN</code>. A deployed gateway stays closed until one is set.</p>
        ) : state?.signedIn ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span>You are signed in as admin.</span><Button variant="outline" onClick={signOut}><LogOut />Sign out</Button></div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span>This is a public demo. Changes need the admin token.</span><Button variant="outline" onClick={openSignIn}><LockKeyhole />Sign in</Button></div>
        )}
      </Section>
      {changed && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-white px-4 py-3 shadow-[0_-6px_20px_-12px_rgb(52_52_61/0.25)] lg:left-64">
          <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-end gap-2 sm:px-4">
            <span className="mr-auto text-sm">{persistent ? "You have unsaved changes." : "Connect a database to save changes."}</span>
            <Button variant="outline" onClick={() => { setDraft(saved); const u: Unit = saved.cacheTtlSeconds % UNITS.days === 0 ? "days" : saved.cacheTtlSeconds % UNITS.hours === 0 ? "hours" : "minutes"; setUnit(u); setTtl(String(saved.cacheTtlSeconds / UNITS[u])); }}>Discard</Button>
            <Button onClick={save} disabled={!persistent || saving || !ttlValid || !modelValid}>{saving ? "Saving…" : "Save changes"}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
