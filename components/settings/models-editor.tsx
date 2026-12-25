"use client";

import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { ProviderMark } from "@/components/shared/provider-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PROVIDER_STYLE } from "@/lib/analytics/provider-style";
import { formatPrice } from "@/lib/utils/format";
import { PROVIDER_IDS, type CustomModel, type ProviderId } from "@/types";

const price = (text: string) => (/^\d+(\.\d+)?$/.test(text.trim()) ? Number(text) : null);

export function ModelsEditor({ value, onChange }: { value: CustomModel[]; onChange: (models: CustomModel[]) => void }) {
  const [provider, setProvider] = useState<ProviderId>("openai");
  const [id, setId] = useState("");
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [error, setError] = useState<string | null>(null);

  function add() {
    const model = { provider, id: id.trim(), input: price(input), output: price(output) };
    if (!/^[\w./:@-]{1,120}$/.test(model.id)) return setError("Enter the model id exactly as the provider writes it.");
    if (model.input === null || model.output === null) return setError("Enter both prices as numbers, for example 0.15. Use 0 for a free model.");
    setError(null);
    onChange([...value.filter((m) => m.provider !== provider || m.id !== model.id), model as CustomModel]);
    setId("");
    setInput("");
    setOutput("");
  }

  return (
    <div className="space-y-4">
      {value.length > 0 && (
        <ul className="divide-y rounded-lg border">
          {value.map((m) => (
            <li key={`${m.provider}:${m.id}`} className="flex items-center gap-3 px-3 py-2 text-sm">
              <ProviderMark provider={m.provider} model={m.id} />
              <span className="ml-auto whitespace-nowrap text-muted-foreground tabular-nums">{formatPrice(m.input)} / {formatPrice(m.output)}</span>
              <Button variant="ghost" size="icon-sm" aria-label={`Remove ${m.id}`} onClick={() => onChange(value.filter((x) => x !== m))}><Trash2 /></Button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-3 sm:grid-cols-[8.5rem_minmax(0,1fr)_7rem_7rem_auto] sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor="new-provider">Provider</Label>
          <Select value={provider} onValueChange={(v) => setProvider(v as ProviderId)}>
            <SelectTrigger id="new-provider" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{PROVIDER_IDS.map((p) => <SelectItem key={p} value={p}>{PROVIDER_STYLE[p].name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5"><Label htmlFor="new-id">Model id</Label><Input id="new-id" value={id} onChange={(e) => setId(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="new-in">Input $/1M</Label><Input id="new-in" inputMode="decimal" value={input} onChange={(e) => setInput(e.target.value)} /></div>
        <div className="space-y-1.5"><Label htmlFor="new-out">Output $/1M</Label><Input id="new-out" inputMode="decimal" value={output} onChange={(e) => setOutput(e.target.value)} /></div>
        <Button variant="outline" onClick={add}><Plus />Add</Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
