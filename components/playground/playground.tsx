"use client";

import { ArrowUp, MessagesSquare, Plug, Square, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { mutate } from "swr";
import { useAccess } from "@/components/layout/access";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState, LoadError } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ApiError, api, useApi } from "@/hooks/use-api";
import { type Exchange, updateConversation, useConversation } from "@/hooks/use-conversation";
import { PROVIDER_STYLE } from "@/lib/analytics/provider-style";
import { cn } from "@/lib/utils/cn";
import { formatDuration, formatPercent, formatPrice } from "@/lib/utils/format";
import type { ChatResponse, ProviderId, ProvidersResponse, SettingsResponse } from "@/types";
import { Message } from "./message";

const EXAMPLES = [
  "What is semantic caching?",
  "Explain semantic caching to me",
  "How does cosine similarity compare two texts?",
];

function Option({ id, label, help, checked, onChange }: { id: string; label: string; help: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <Label htmlFor={id}>{label}</Label>
        <p id={`${id}-help`} className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{help}</p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} aria-describedby={`${id}-help`} />
    </div>
  );
}

export function Playground() {
  const providers = useApi<ProvidersResponse>("/api/providers");
  const settings = useApi<SettingsResponse>("/api/settings");
  if (providers.error && !providers.data) return <LoadError error={providers.error} onRetry={() => providers.mutate()} />;
  if (settings.error && !settings.data) return <LoadError error={settings.error} onRetry={() => settings.mutate()} />;
  if (!providers.data || !settings.data) {
    return <div className="space-y-5"><Skeleton className="h-14 w-72" /><Skeleton className="h-[60vh]" /></div>;
  }
  return <Workspace providers={providers.data.providers} settings={settings.data.settings} />;
}

function Workspace({ providers, settings }: { providers: ProvidersResponse["providers"]; settings: SettingsResponse["settings"] }) {
  const { openSignIn } = useAccess();
  const conversation = useConversation();
  const configured = providers.filter((p) => p.configured);
  const [provider, setProvider] = useState<ProviderId>(
    () => (configured.find((p) => p.id === settings.defaultProvider) ?? configured[0])?.id ?? settings.defaultProvider,
  );
  const [chosenModel, setChosenModel] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [system, setSystem] = useState("");
  const [useCache, setUseCache] = useState(true);
  const [useContext, setUseContext] = useState(false);
  const [fallback, setFallback] = useState(settings.fallbackEnabled);
  const [showOptions, setShowOptions] = useState(false);
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  const models = providers.find((p) => p.id === provider)?.models ?? [];
  const fallbackModel = provider === settings.defaultProvider ? settings.defaultModel : models[0]?.id;
  const model = models.find((m) => m.id === chosenModel) ?? models.find((m) => m.id === fallbackModel) ?? models[0];

  useEffect(() => {
    if (conversation.length) end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [conversation.length]);
  // Leaving the page cancels the wait; the unfinished turn would stay stuck otherwise.
  useEffect(() => () => request.current?.abort(), []);

  async function send(prompt: string, replaceId?: string) {
    if (!prompt.trim() || busy || !model) return;
    const id = crypto.randomUUID();
    const earlier = conversation.filter((e): e is Exchange & { response: ChatResponse } => e.response !== null && e.id !== replaceId);
    const history = useContext
      ? earlier.slice(-20).flatMap((e) => [
          { role: "user" as const, content: e.prompt },
          { role: "assistant" as const, content: e.response.content },
        ])
      : [];
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setDraft("");
    updateConversation((list) => [...list.filter((e) => e.id !== replaceId), { id, prompt, response: null, error: null }]);
    const settle = (change: Partial<Exchange>) =>
      updateConversation((list) => list.map((e) => (e.id === id ? { ...e, ...change } : e)));
    try {
      const response = await api<ChatResponse>("/api/chat", {
        method: "POST",
        signal: controller.signal,
        body: {
          prompt, provider, model: model.id, history, useCache, allowFallback: fallback,
          ...(system.trim() ? { system: system.trim() } : {}),
        },
      });
      settle({ response });
      // Dashboards show this request the next time they are opened.
      void mutate((key) => typeof key === "string" && /^\/api\/(cache|analytics|providers)/.test(key));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) openSignIn();
      settle({
        error: controller.signal.aborted
          ? { code: "stopped", message: "You stopped waiting. The provider may still have finished and billed the call." }
          : { code: e instanceof ApiError ? e.code : "unknown", message: e instanceof ApiError ? e.message : "Something went wrong." },
      });
    } finally {
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
        input.current?.focus();
      }
    }
  }

  return (
    <>
      <PageHeader title="AI Playground" description="Ask something, then ask it again in other words to see the semantic cache answer.">
        <Button variant="outline" onClick={() => updateConversation(() => [])} disabled={busy || conversation.length === 0}>
          <Trash2 />Clear conversation
        </Button>
      </PageHeader>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <Card className="flex min-h-[calc(100dvh-13rem)] flex-col">
          <div className="flex-1 space-y-10 p-5 sm:p-7" aria-live="polite">
            {configured.length === 0 ? (
              <EmptyState icon={Plug} title="No provider has an API key yet" action={<Button asChild><Link href="/providers">See how to add one</Link></Button>}>
                Add a key for OpenAI, Claude, Gemini or Groq as an environment variable and restart the app.
              </EmptyState>
            ) : conversation.length === 0 ? (
              <EmptyState icon={MessagesSquare} title="Start with a question">
                <p>Ask the first two in a row to compare a new answer with a cached one.</p>
                <div className="mt-5 flex flex-col items-center gap-2">
                  {EXAMPLES.map((text) => (
                    <Button key={text} variant="outline" className="h-auto min-h-9 py-1.5 whitespace-normal" onClick={() => send(text)}>{text}</Button>
                  ))}
                </div>
              </EmptyState>
            ) : (
              conversation.map((exchange) => (
                <Message key={exchange.id} exchange={exchange} waitingFor={PROVIDER_STYLE[provider].name} onRetry={() => send(exchange.prompt, exchange.id)} />
              ))
            )}
            <div ref={end} className="scroll-mb-40" />
          </div>
          <form
            className="sticky bottom-0 rounded-b-xl border-t bg-white p-3 sm:p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void send(draft);
            }}
          >
            <div className="flex items-end gap-2">
              <Textarea
                ref={input}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void send(draft);
                  }
                }}
                aria-label="Prompt"
                placeholder="Ask a question"
                maxLength={20_000}
                rows={1}
                disabled={configured.length === 0}
                className="field-sizing-content max-h-48 min-h-11 resize-none py-2.5 text-[15px]"
              />
              {busy ? (
                <Button size="icon" variant="outline" className="size-11" aria-label="Stop waiting" onClick={() => request.current?.abort()}><Square /></Button>
              ) : (
                <Button type="submit" size="icon" className="size-11" aria-label="Send" disabled={!draft.trim() || configured.length === 0}><ArrowUp className="size-5" /></Button>
              )}
            </div>
          </form>
        </Card>
        <Card className="order-first space-y-5 p-5 lg:sticky lg:top-9 lg:order-none">
          <div className="space-y-1.5">
            <Label htmlFor="provider">Provider</Label>
            <Select value={provider} onValueChange={(v) => { setProvider(v as ProviderId); setChosenModel(null); }}>
              <SelectTrigger id="provider" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {providers.map((p) => (
                  <SelectItem key={p.id} value={p.id} disabled={!p.configured}>{p.name}{!p.configured && " (no key)"}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="model">Model</Label>
            <Select value={model?.id ?? ""} onValueChange={setChosenModel}>
              <SelectTrigger id="model" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{models.map((m) => <SelectItem key={m.id} value={m.id}>{m.label}</SelectItem>)}</SelectContent>
            </Select>
            {model?.price && (
              <p className="text-[13px] text-muted-foreground">
                {formatPrice(model.price.input)} in, {formatPrice(model.price.output)} out per million tokens
              </p>
            )}
          </div>
          <Button variant="outline" size="sm" className="w-full lg:hidden" aria-expanded={showOptions} onClick={() => setShowOptions(!showOptions)}>
            {showOptions ? "Hide options" : "More options"}
          </Button>
          <div className={cn("space-y-4 border-t pt-5", !showOptions && "hidden lg:block")}>
            <Option
              id="use-cache" label="Use the cache" checked={useCache} onChange={setUseCache}
              help={settings.cacheEnabled ? `Match at ${formatPercent(settings.similarityThreshold)} or above. ${settings.cacheTtlSeconds ? `Answers are kept for ${formatDuration(settings.cacheTtlSeconds)}` : "Answers never expire"}.` : "Switched off for everyone in Settings."}
            />
            <Option
              id="use-context" label="Remember the conversation" checked={useContext} onChange={setUseContext}
              help="Sends earlier turns along. Those answers depend on context, so they skip the cache."
            />
            <Option
              id="fallback" label="Allow fallback" checked={fallback} onChange={setFallback}
              help="If this provider fails, try another one and say so."
            />
          </div>
          <div className={cn("space-y-1.5 border-t pt-5", !showOptions && "hidden lg:block")}>
            <Label htmlFor="system">System instruction</Label>
            <Textarea id="system" value={system} onChange={(e) => setSystem(e.target.value)} maxLength={8000} placeholder="Optional, such as: Answer in two sentences." />
          </div>
        </Card>
      </div>
    </>
  );
}
