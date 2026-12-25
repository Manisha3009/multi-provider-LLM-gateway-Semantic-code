"use client";

import { Eraser, TimerOff } from "lucide-react";
import { useState } from "react";
import { mutate } from "swr";
import { useAccess } from "@/components/layout/access";
import { ConfirmDialog } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { api } from "@/hooks/use-api";

const count = (n: number) => `${n} ${n === 1 ? "entry" : "entries"}`;
export const refreshCache = () => mutate((key) => typeof key === "string" && key.startsWith("/api/cache"));

export function CacheActions() {
  const { run } = useAccess();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function act(path: string, method: string, body: unknown, message: (n: number) => string) {
    setBusy(true);
    await run(() => api<{ deleted: number }>(path, { method, body }), (r) => message(r.deleted));
    await refreshCache();
    setBusy(false);
  }

  return (
    <>
      <Button
        variant="outline"
        disabled={busy}
        onClick={() => act("/api/cache/cleanup", "POST", undefined, (n) => (n ? `Removed ${count(n)} past expiry` : "Nothing has expired"))}
      >
        <TimerOff />Remove expired
      </Button>
      <Button variant="outline" className="text-destructive" disabled={busy} onClick={() => setConfirming(true)}><Eraser />Clear cache</Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="Clear the whole cache?"
        description="This deletes every stored answer and embedding for all providers. It cannot be undone. Your analytics history stays."
        action="Clear cache"
        onConfirm={() => act("/api/cache/clear", "DELETE", { confirm: "CLEAR" }, (n) => `Cleared ${count(n)}`)}
      />
    </>
  );
}
