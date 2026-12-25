"use client";

import { useSyncExternalStore } from "react";

const never = () => () => {};

/** Reads something only the browser knows, with a stand-in for server rendering. */
export const useBrowserValue = (read: () => string, server: string) => useSyncExternalStore(never, read, () => server);

export const useTimeZone = () => useBrowserValue(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", "");
export const useOrigin = () => useBrowserValue(() => window.location.origin, "http://localhost:3000");
