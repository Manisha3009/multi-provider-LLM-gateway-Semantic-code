"use client";

import { Search } from "lucide-react";
import { useState } from "react";
import { ProviderMark } from "@/components/shared/provider-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ApiError, api } from "@/hooks/use-api";
import { SimilarityMeter } from "@/components/shared/similarity-meter";
import type { CacheSearchResponse } from "@/types";

/** Tries a prompt against the cache without calling an LLM. Useful for tuning the threshold. */
export function SimilaritySearch() {
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CacheSearchResponse | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setResult(await api<CacheSearchResponse>("/api/cache/search", { method: "POST", body: { prompt } }));
    } catch (e) {
      setResult(null);
      setError(e instanceof ApiError ? e.message : "The search failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Test a prompt against the cache</CardTitle>
          <CardDescription>Ranks stored prompts by vector similarity. It makes one small embedding call and no LLM call, and does not count as a hit.</CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
          <Input value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Type a prompt in your own words" aria-label="Prompt to compare" maxLength={20_000} />
          <Button type="submit" disabled={!prompt.trim() || busy}><Search />{busy ? "Comparing…" : "Find similar"}</Button>
        </form>
        {error && <p role="alert" className="mt-4 rounded-lg bg-rose px-3 py-2 text-sm text-rose-ink">{error}</p>}
        {result && result.matches.length === 0 && <p className="mt-4 text-sm text-muted-foreground">No stored prompt has an embedding from {result.embeddingModel} yet.</p>}
        {result && result.matches.length > 0 && (
          <ul className="mt-5 divide-y border-t">
            {result.matches.map((m) => (
              <li key={m.id} className="grid gap-x-8 gap-y-3 py-4 md:grid-cols-[minmax(0,1fr)_16rem]">
                <div className="min-w-0 text-sm">
                  <p className="line-clamp-2 font-medium break-words">{m.prompt}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3">
                    <ProviderMark provider={m.provider} model={m.model} />
                    {m.aboveThreshold ? (
                      <Badge variant="lavender">Would match</Badge>
                    ) : (
                      <Badge>{m.similarity >= result.threshold ? "Numbers differ" : "Below threshold"}</Badge>
                    )}
                  </div>
                </div>
                <SimilarityMeter similarity={m.similarity} threshold={result.threshold} />
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
