"use client";

import { useSyncExternalStore } from "react";
import type { ChatResponse } from "@/types";

export interface Exchange {
  id: string;
  prompt: string;
  response: ChatResponse | null;
  error: { message: string; code: string } | null;
}

const KEY = "gateway-conversation";
const EMPTY: Exchange[] = [];
let exchanges: Exchange[] | null = null;
const listeners = new Set<() => void>();

function load(): Exchange[] {
  if (exchanges) return exchanges;
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "[]") as Exchange[];
    // A request cut off by a reload will never finish.
    exchanges = Array.isArray(saved) ? saved.filter((e) => e.response || e.error) : EMPTY;
  } catch {
    exchanges = EMPTY;
  }
  return exchanges;
}

export function updateConversation(change: (current: Exchange[]) => Exchange[]) {
  exchanges = change(load());
  try {
    sessionStorage.setItem(KEY, JSON.stringify(exchanges));
  } catch {
    // Storage can be full or blocked; the conversation then lives until reload.
  }
  listeners.forEach((notify) => notify());
}

/** The playground conversation, kept for this browser tab. */
export const useConversation = () =>
  useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    load,
    () => EMPTY,
  );
