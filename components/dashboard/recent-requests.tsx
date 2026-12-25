"use client";

import { MessagesSquare } from "lucide-react";
import { CacheBadge } from "@/components/shared/cache-badge";
import { ProviderMark } from "@/components/shared/provider-mark";
import { EmptyState, PlaygroundLink } from "@/components/shared/states";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatMs, formatUsd } from "@/lib/utils/format";
import type { RecentRequest } from "@/types";

export function RecentRequests({ requests }: { requests: RecentRequest[] | undefined }) {
  return (
    <Card>
      <CardHeader className="pb-3"><CardTitle>Recent requests</CardTitle></CardHeader>
      {!requests ? (
        <div className="space-y-2 p-5 pt-0"><Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" /></div>
      ) : requests.length === 0 ? (
        <EmptyState icon={MessagesSquare} title="No requests yet" action={<PlaygroundLink />}>
          Ask something in the playground, then ask it again in other words to see the cache answer.
        </EmptyState>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Prompt</TableHead><TableHead>Provider</TableHead><TableHead>Result</TableHead>
              <TableHead numeric>Time</TableHead><TableHead numeric>Est. cost</TableHead><TableHead numeric>When</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {requests.slice(0, 8).map((r) => (
              <TableRow key={r.id}>
                <TableCell className="max-w-72 min-w-44 truncate" title={r.prompt}>{r.prompt}</TableCell>
                <TableCell><ProviderMark provider={r.provider} /></TableCell>
                <TableCell>
                  {r.status === "error" ? (
                    <Badge variant="rose">FAILED · {(r.errorCode ?? "unknown").replace(/^provider_/, "").replaceAll("_", " ")}</Badge>
                  ) : (
                    <CacheBadge status={r.cacheStatus} similarity={r.similarity} />
                  )}
                </TableCell>
                <TableCell numeric>{formatMs(r.latencyMs)}</TableCell>
                <TableCell numeric>{formatUsd(r.estimatedCostUsd)}</TableCell>
                <TableCell numeric className="text-muted-foreground">{formatDate(r.createdAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}
