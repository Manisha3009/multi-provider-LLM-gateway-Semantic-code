import type { AppSettings, ModelInfo, ModelPrice, ProviderId } from "@/types";

/**
 * Built-in models and list prices in USD per million tokens (standard tier,
 * short context). Checked in December 2026; providers change both often, so
 * Settings > Models and pricing can override a price or add a model without a
 * code change.
 *
 * `prices` is ordered by start date, because some published prices are scheduled.
 */
interface CatalogModel {
  id: string;
  label: string;
  prices: [ModelPrice, ...(ModelPrice & { from: string })[]];
}

interface CatalogProvider {
  name: string;
  keyUrl: string;
  pricingUrl: string;
  models: [CatalogModel, ...CatalogModel[]];
}

export const CATALOG: Record<ProviderId, CatalogProvider> = {
  openai: {
    name: "OpenAI",
    keyUrl: "https://platform.openai.com/api-keys",
    pricingUrl: "https://developers.openai.com/api/docs/pricing",
    models: [
      { id: "gpt-6.2-sol", label: "GPT-6.2 Sol", prices: [{ input: 2, output: 10 }] },
      { id: "gpt-6.3-astra", label: "GPT-6.3 Astra", prices: [{ input: 8, output: 40 }] },
      { id: "gpt-6.1-terra", label: "GPT-6.1 Terra", prices: [{ input: 1, output: 5 }] },
      { id: "gpt-6-luna", label: "GPT-6 Luna", prices: [{ input: 0.1, output: 0.5 }] },
    ],
  },
  anthropic: {
    name: "Claude",
    keyUrl: "https://platform.claude.com/settings/keys",
    pricingUrl: "https://platform.claude.com/docs/en/about-claude/pricing",
    models: [
      { id: "claude-opus-5-6", label: "Claude Opus 5.6", prices: [{ input: 4, output: 20 }] },
      { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", prices: [{ input: 2, output: 10 }] },
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", prices: [{ input: 0.1, output: 0.5 }] },
    ],
  },
  google: {
    name: "Gemini",
    keyUrl: "https://aistudio.google.com/apikey",
    pricingUrl: "https://ai.google.dev/gemini-api/docs/pricing",
    models: [
      {
        id: "gemini-3.8-flash",
        label: "Gemini 3.8 Flash",
        prices: [
          { input: 0.75, output: 3.75 },
          { from: "2027-01-01", input: 1.5, output: 7.5 },
        ],
      },
      { id: "gemini-4-argon", label: "Gemini 4 Argon", prices: [{ input: 4, output: 20 }] },
      { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", prices: [{ input: 0.3, output: 2.5 }] },
    ],
  },
  groq: {
    name: "Groq",
    keyUrl: "https://console.groq.com/keys",
    pricingUrl: "https://groq.com/pricing",
    models: [
      { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B", prices: [{ input: 0.33, output: 0.71 }] },
      { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B", prices: [{ input: 0.17, output: 0.36 }] },
    ],
  },
};

function priceOn(model: CatalogModel, date: Date): ModelPrice {
  const day = date.toISOString().slice(0, 10);
  let current: ModelPrice = model.prices[0];
  for (const price of model.prices.slice(1) as (ModelPrice & { from: string })[]) {
    if (price.from <= day) current = price;
  }
  return { input: current.input, output: current.output };
}

/** Built-in models merged with the ones added on the Settings page. */
export function listModels(
  provider: ProviderId,
  customModels: AppSettings["customModels"],
  date = new Date(),
): ModelInfo[] {
  const mine = customModels.filter((m) => m.provider === provider);
  const builtIn = CATALOG[provider].models.map((model): ModelInfo => {
    const override = mine.find((m) => m.id === model.id);
    return {
      id: model.id,
      label: model.label,
      price: override ? { input: override.input, output: override.output } : priceOn(model, date),
      custom: Boolean(override),
    };
  });
  const added = mine
    .filter((m) => !builtIn.some((b) => b.id === m.id))
    .map((m): ModelInfo => ({ id: m.id, label: m.id, price: { input: m.input, output: m.output }, custom: true }));
  return [...builtIn, ...added];
}

export const defaultModelOf = (provider: ProviderId): string => CATALOG[provider].models[0].id;
