"use client";

import { KeyRound, LockKeyhole } from "lucide-react";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { toast } from "sonner";
import { mutate } from "swr";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, api, useApi } from "@/hooks/use-api";
import type { AuthState } from "@/types";

interface Access {
  state: AuthState | undefined;
  /** Runs an admin action, reports the outcome, and offers sign-in when it is needed. */
  run: <T>(work: () => Promise<T>, success: string | ((result: T) => string)) => Promise<T | undefined>;
  openSignIn: () => void;
  signOut: () => Promise<void>;
}

const AccessContext = createContext<Access | null>(null);

export function useAccess(): Access {
  const access = useContext(AccessContext);
  if (!access) throw new Error("useAccess needs AccessProvider");
  return access;
}

function SignInForm({ onDone }: { onDone?: () => void }) {
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth", { method: "POST", body: { token } });
      await mutate(() => true);
      onDone?.();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-5 space-y-3 text-left">
      <Label htmlFor="admin-token">Admin token</Label>
      <Input
        id="admin-token"
        type="password"
        autoComplete="current-password"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby="admin-token-help"
      />
      <p id="admin-token-help" className={error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
        {error ?? "This is the ADMIN_TOKEN value from your environment variables."}
      </p>
      <Button type="submit" className="w-full" disabled={!token || busy}>{busy ? "Signing in…" : "Sign in"}</Button>
    </form>
  );
}

export function AccessProvider({ children }: { children: React.ReactNode }) {
  const { data: state, error } = useApi<AuthState>("/api/auth");
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  const run = useCallback<Access["run"]>(async (work, success) => {
    try {
      const result = await work();
      toast.success(typeof success === "function" ? success(result) : success);
      return result;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setOpen(true);
      toast.error(e instanceof ApiError ? e.message : "Something went wrong.");
      return undefined;
    }
  }, []);
  const signOut = useCallback(async () => {
    await run(() => api("/api/auth", { method: "DELETE" }), "Signed out");
    await mutate(() => true, undefined, { revalidate: true });
  }, [run]);
  const value = useMemo<Access>(() => ({ state, run, signOut, openSignIn: () => setOpen(true) }), [state, run, signOut]);

  const locked = state?.accessRequired && !state.signedIn && pathname !== "/docs";
  let content = children;
  if (!state && !error) {
    content = <div className="space-y-4" aria-label="Loading"><Skeleton className="h-9 w-56" /><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  } else if (locked) {
    const Icon = state.misconfigured ? KeyRound : LockKeyhole;
    content = (
      <Card className="mx-auto mt-[8vh] max-w-sm p-7 text-center">
        <span className="mx-auto grid size-12 place-items-center rounded-2xl bg-lavender text-plum-ink"><Icon aria-hidden className="size-5.5" /></span>
        <h1 className="mt-4 text-lg font-semibold">{state.misconfigured ? "Finish securing this deployment" : "Sign in to the gateway"}</h1>
        {state.misconfigured ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Set <code className="font-mono">ADMIN_TOKEN</code> to a random value of at least 16 characters in your environment
            variables, then redeploy. Until then the gateway stays closed, so nobody can spend your provider credits.
          </p>
        ) : (
          <SignInForm />
        )}
      </Card>
    );
  }

  return (
    <AccessContext.Provider value={value}>
      {content}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogTitle>Admin sign-in</DialogTitle>
          <DialogDescription>Deleting entries, testing keys and changing settings need the admin token.</DialogDescription>
          <SignInForm onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </AccessContext.Provider>
  );
}
