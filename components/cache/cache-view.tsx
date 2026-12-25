"use client";

import { ChevronLeft, ChevronRight, Database, Layers, Search, SearchX, TimerOff, Trash2, Zap } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { useAccess } from "@/components/layout/access";
import { PageHeader } from "@/components/shared/page-header";
import { ProviderMark } from "@/components/shared/provider-mark";
import { StatTile } from "@/components/shared/stat-tile";
import { EmptyState, LoadError, PlaygroundLink } from "@/components/shared/states";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, useApi } from "@/hooks/use-api";
import { PROVIDER_STYLE } from "@/lib/analytics/provider-style";
import { formatDate, formatNumber } from "@/lib/utils/format";
import { PROVIDER_IDS, type CacheEntriesResponse, type CacheEntry, type CacheStatsResponse } from "@/types";
import { CacheActions, refreshCache } from "./cache-actions";
import { EntryDetails } from "./entry-details";
import { SimilaritySearch } from "./similarity-search";

const PAGE_SIZE = 20;

export function CacheView() {
  const { run } = useAccess();
  const [q, setQ] = useState("");
  const [provider, setProvider] = useState("all");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("newest");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<CacheEntry | null>(null);
  const [deleting, setDeleting] = useState<CacheEntry | null>(null);

  const text = useDeferredValue(q.trim());
  const query = new URLSearchParams({ q: text, provider: provider === "all" ? "" : provider, status, sort, page: String(page), pageSize: String(PAGE_SIZE) });
  const { data, error, mutate } = useApi<CacheEntriesResponse>(`/api/cache/entries?${query}`);
  const { data: stats } = useApi<CacheStatsResponse>("/api/cache/stats?range=7d");
  const filtered = Boolean(text) || provider !== "all" || status !== "all";
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  function filter(set: (value: string) => void) {
    return (value: string) => {
      set(value);
      setPage(1);
    };
  }

  async function remove(entry: CacheEntry) {
    await run(() => api(`/api/cache/entries/${entry.id}`, { method: "DELETE" }), "Entry deleted");
    setOpen(null);
    if (data?.entries.length === 1 && page > 1) setPage(page - 1);
    await refreshCache();
  }

  if (error && !data) {
    return (
      <>
        <PageHeader title="Semantic Cache" description="Stored prompts, their answers and embeddings." />
        <LoadError error={error} onRetry={() => mutate()} />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Semantic Cache" description="Stored prompts, their answers and embeddings.">
        <CacheActions />
      </PageHeader>
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile loading={!stats} tone="lavender" icon={Database} label="Entries" value={formatNumber(stats?.entries.total ?? 0)} />
          <StatTile loading={!stats} tone="sage" icon={Zap} label="Active" value={formatNumber(stats?.entries.active ?? 0)} />
          <StatTile loading={!stats} tone="peach" icon={TimerOff} label="Expired" value={formatNumber(stats?.entries.expired ?? 0)} />
          <StatTile loading={!stats} tone="rose" icon={Layers} label="Embeddings" value={formatNumber(stats?.entries.embeddings ?? 0)} />
        </div>
        <SimilaritySearch />
        <Card>
          <CardHeader className="items-center pb-4">
            <CardTitle>Entries</CardTitle>
            <div className="flex w-full flex-wrap gap-2 sm:w-auto">
              <div className="relative w-full sm:w-60">
                <Search aria-hidden className="absolute top-2.5 left-3 size-4 text-muted-foreground" />
                <Input type="search" value={q} onChange={(e) => filter(setQ)(e.target.value)} placeholder="Search text" aria-label="Search prompts and answers" className="pl-9" maxLength={200} />
              </div>
              <Select value={provider} onValueChange={filter(setProvider)}>
                <SelectTrigger aria-label="Provider"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All providers</SelectItem>
                  {PROVIDER_IDS.map((id) => <SelectItem key={id} value={id}>{PROVIDER_STYLE[id].name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={status} onValueChange={filter(setStatus)}>
                <SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">Any status</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="expired">Expired</SelectItem></SelectContent>
              </Select>
              <Select value={sort} onValueChange={filter(setSort)}>
                <SelectTrigger aria-label="Sort by"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="newest">Newest first</SelectItem><SelectItem value="hits">Most hits</SelectItem><SelectItem value="expiry">Expiring soonest</SelectItem></SelectContent>
              </Select>
            </div>
          </CardHeader>
          {!data ? (
            <div className="space-y-2 p-5 pt-0">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-11" />)}</div>
          ) : data.entries.length === 0 ? (
            filtered ? (
              <EmptyState icon={SearchX} title="No entry matches these filters" action={<Button variant="outline" onClick={() => { setQ(""); setProvider("all"); setStatus("all"); setPage(1); }}>Reset filters</Button>} />
            ) : (
              <EmptyState icon={Database} title="The cache is empty" action={<PlaygroundLink />}>The first answer from a provider is stored here automatically.</EmptyState>
            )
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Prompt</TableHead><TableHead>Provider and model</TableHead><TableHead>Status</TableHead>
                  <TableHead numeric>Hits</TableHead><TableHead numeric>Stored</TableHead><TableHead><span className="sr-only">Actions</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.entries.map((entry) => (
                  <TableRow key={entry.id} className="hover:bg-[#fbf9f4]">
                    <TableCell className="max-w-80 min-w-48">
                      <button className="block w-full truncate rounded text-left font-medium hover:text-primary hover:underline" onClick={() => setOpen(entry)}>{entry.originalPrompt}</button>
                    </TableCell>
                    <TableCell className="min-w-52"><ProviderMark provider={entry.provider} model={entry.model} /></TableCell>
                    <TableCell>
                      <span className="flex gap-1.5">
                        {entry.expired ? <Badge variant="rose">Expired</Badge> : <Badge variant="sage">Active</Badge>}
                        {!entry.hasEmbedding && <Badge>Exact only</Badge>}
                      </span>
                    </TableCell>
                    <TableCell numeric>{formatNumber(entry.hitCount)}</TableCell>
                    <TableCell numeric className="text-muted-foreground">{formatDate(entry.createdAt)}</TableCell>
                    <TableCell numeric><Button variant="ghost" size="icon-sm" aria-label={`Delete: ${entry.originalPrompt.slice(0, 60)}`} onClick={() => setDeleting(entry)}><Trash2 /></Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {data && data.total > PAGE_SIZE && (
            <div className="flex items-center justify-between border-t px-5 py-3 text-sm text-muted-foreground">
              <span>{formatNumber(data.total)} entries, page {page} of {pages}</span>
              <div className="flex gap-1">
                <Button variant="outline" size="icon-sm" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft /></Button>
                <Button variant="outline" size="icon-sm" aria-label="Next page" disabled={page >= pages} onClick={() => setPage(page + 1)}><ChevronRight /></Button>
              </div>
            </div>
          )}
        </Card>
      </div>
      <Dialog open={open !== null} onOpenChange={(v) => !v && setOpen(null)}>
        {open && <EntryDetails entry={open} onDelete={() => setDeleting(open)} />}
      </Dialog>
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(v) => !v && setDeleting(null)}
        title="Delete this entry?"
        description={<>“{deleting?.originalPrompt.slice(0, 140)}” will be answered by a provider again the next time it is asked.</>}
        action="Delete entry"
        onConfirm={() => deleting && void remove(deleting)}
      />
    </>
  );
}
