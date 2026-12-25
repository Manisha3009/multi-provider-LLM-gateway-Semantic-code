"use client";

import {
  Activity, BookOpen, ChartNoAxesColumn, Database, LayoutDashboard, type LucideIcon, Menu, MessagesSquare, Plug, SlidersHorizontal,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useApi } from "@/hooks/use-api";
import { cn } from "@/lib/utils/cn";
import type { HealthResponse } from "@/types";
import { AccessProvider } from "./access";

const NAV: { heading: string; items: { href: string; label: string; icon: LucideIcon }[] }[] = [
  {
    heading: "Use",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/playground", label: "AI Playground", icon: MessagesSquare },
      { href: "/providers", label: "Providers", icon: Plug },
      { href: "/cache", label: "Semantic Cache", icon: Database },
    ],
  },
  {
    heading: "Measure",
    items: [
      { href: "/analytics/cache", label: "Cache Analytics", icon: Activity },
      { href: "/analytics/providers", label: "Provider Analytics", icon: ChartNoAxesColumn },
    ],
  },
  {
    heading: "Configure",
    items: [
      { href: "/docs", label: "API Documentation", icon: BookOpen },
      { href: "/settings", label: "Settings", icon: SlidersHorizontal },
    ],
  },
];

const CACHE_LABEL: Record<HealthResponse["semanticCache"], { text: string; color: string }> = {
  ready: { text: "Semantic cache ready", color: "var(--chart-green)" },
  exact_only: { text: "Exact matches only", color: "var(--chart-amber)" },
  disabled: { text: "Cache switched off", color: "var(--chart-neutral)" },
  unavailable: { text: "Cache unavailable", color: "var(--chart-rose)" },
};

function Brand() {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5 rounded-md">
      <Image src="/icons/logo.svg" alt="" width={34} height={34} priority />
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold">LLM Gateway</span>
        <span className="block text-xs text-muted-foreground">with semantic cache</span>
      </span>
    </Link>
  );
}

function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { data: health } = useApi<HealthResponse>("/api/health");
  const status = health && CACHE_LABEL[health.semanticCache];
  return (
    <div className="flex h-full flex-col gap-6 p-5">
      <Brand />
      <nav aria-label="Main" className="flex-1 space-y-5">
        {NAV.map((group) => (
          <div key={group.heading}>
            <p className="px-3 pb-1.5 text-xs text-muted-foreground">{group.heading}</p>
            <ul className="space-y-0.5">
              {group.items.map(({ href, label, icon: Icon }) => {
                const active = pathname === href;
                return (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={onNavigate}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors",
                        active ? "bg-lavender font-medium text-plum-ink" : "hover:bg-secondary",
                      )}
                    >
                      <Icon aria-hidden className={cn("size-4.5", !active && "text-muted-foreground")} strokeWidth={1.75} />
                      {label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      {status && (
        <p className="flex items-center gap-2 border-t pt-4 text-[13px] text-muted-foreground">
          <span aria-hidden className="size-2 rounded-full" style={{ background: status.color }} />
          {status.text}
        </p>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[16rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh overflow-y-auto border-r bg-white lg:block"><Navigation /></aside>
      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-white px-4 lg:hidden">
        <Brand />
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button variant="ghost" size="icon" aria-label="Open menu"><Menu /></Button></DialogTrigger>
          <DialogContent side="left" aria-describedby={undefined}>
            <DialogTitle className="sr-only">Menu</DialogTitle>
            <Navigation onNavigate={() => setOpen(false)} />
          </DialogContent>
        </Dialog>
      </div>
      <main id="main" className="mx-auto w-full max-w-[1240px] px-4 py-6 sm:px-8 sm:py-9">
        <AccessProvider>{children}</AccessProvider>
      </main>
    </div>
  );
}
