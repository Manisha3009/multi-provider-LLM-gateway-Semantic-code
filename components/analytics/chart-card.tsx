"use client";

import { ChartColumn, Table2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils/cn";

export interface LegendItem {
  label: string;
  color: string;
}

/** A chart with its legend, an empty state, and the same numbers as a table. */
export function ChartCard({
  title, description, legend, columns, rows, empty, loading, children, className,
}: {
  title: string;
  description?: string;
  legend?: LegendItem[];
  columns: string[];
  rows: (string | number)[][];
  /** Message to show instead of the chart when there is nothing to plot. */
  empty: string | null;
  loading?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  const showTable = asTable && !empty && !loading;
  return (
    <Card className={cn("flex min-w-0 flex-col", className)}>
      <CardHeader className="flex-nowrap">
        <div>
          <CardTitle>{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </div>
        {!empty && !loading && (
          <Button variant="ghost" size="sm" className="-mt-1 -mr-2" onClick={() => setAsTable(!asTable)}>
            {asTable ? <ChartColumn /> : <Table2 />}
            {asTable ? "Chart" : "Table"}
          </Button>
        )}
      </CardHeader>
      {legend && !empty && !loading && !showTable && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 px-5 pt-3 text-[13px] text-muted-foreground">
          {legend.map((item) => (
            <li key={item.label} className="flex items-center gap-1.5">
              <span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: item.color }} />
              {item.label}
            </li>
          ))}
        </ul>
      )}
      <div className="flex-1 pt-4 pb-5">
        {loading ? (
          <div className="px-5"><Skeleton className="h-56" /></div>
        ) : empty ? (
          <p className="grid h-56 place-items-center px-8 text-center text-sm text-muted-foreground"><span className="max-w-xs">{empty}</span></p>
        ) : showTable ? (
          <div className="max-h-64 overflow-y-auto">
            <Table>
              <TableHeader>
                <TableRow>{columns.map((c, i) => <TableHead key={c} numeric={i > 0}>{c}</TableHead>)}</TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row, r) => (
                  <TableRow key={r}>{row.map((cell, i) => <TableCell key={i} numeric={i > 0} className="py-2">{cell}</TableCell>)}</TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <div className="px-3">{children}</div>
        )}
      </div>
    </Card>
  );
}
