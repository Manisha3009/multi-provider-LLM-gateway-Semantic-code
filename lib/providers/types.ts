import type { ChatTurn, ProviderId } from "@/types";

export interface GenerateInput {
  model: string;
  messages: ChatTurn[];
  system?: string;
  maxOutputTokens: number;
}

/** What every adapter returns, whatever the provider's own response looks like. */
export interface GenerateOutput {
  text: string;
  /** null when the provider sent no usage; the gateway then estimates and says so. */
  usage: { inputTokens: number; outputTokens: number } | null;
  /** The answer stopped at the output limit. Such answers are never cached. */
  truncated: boolean;
}

export interface ProviderAdapter {
  id: ProviderId;
  generate(input: GenerateInput, signal: AbortSignal): Promise<GenerateOutput>;
  /** Cheap authenticated call (model list) that spends no tokens. */
  ping(signal: AbortSignal): Promise<void>;
}
