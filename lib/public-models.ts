export type PublicModelPrice = {
  id: string;
  name: string;
  platform: string;
  official_input_price: string | null;
  minimum_input_price: string | null;
  protocol: Protocol;
  /** What the model produces, as Hive names it: "text", or "image" for one that also bills the images it outputs. */
  kind: string;
  cache_mode: CacheMode;
  context_window: number | null;
  /** The vendor's knowledge cutoff, as precise as the vendor gives it: "YYYY-MM-DD" or "YYYY-MM"; null when not known. */
  knowledge_cutoff: string | null;
  capabilities: string[];
  official_prices: ModelPrices;
  minimum_prices: ModelPrices | null;
};

/** The APIs Hive serves a model through; a model on any other is left out of the list. */
export const PROTOCOLS = ["responses", "messages", "gemini", "compat"] as const;
export type Protocol = typeof PROTOCOLS[number];

/** How a model bills its prompt cache; a model with any other mode is left out of the list. */
export const CACHE_MODES = ["none", "read", "read_write"] as const;
export type CacheMode = typeof CACHE_MODES[number];

/** Every item this page can price, in the order a model's prices are listed. */
export const PRICE_ITEMS = ["input", "output", "output_image", "cache_read", "cache_write_5m", "cache_write_1h"] as const;
export type PriceItem = typeof PRICE_ITEMS[number];
export type ModelPrices = Partial<Record<PriceItem, string | null>>;

/**
 * The items Hive prices for a model: input and output, the cache items its
 * cache mode adds, and for an image model the image tokens it outputs, which
 * its vendor charges apart from text.
 */
function billedItems(cacheMode: CacheMode, kind: string): PriceItem[] {
  return PRICE_ITEMS.filter((item) => {
    switch (item) {
      case "input": case "output": return true;
      case "output_image": return kind === "image";
      case "cache_read": return cacheMode !== "none";
      case "cache_write_5m": case "cache_write_1h": return cacheMode === "read_write";
    }
  });
}

export type PublicModelPrices = {
  currency: "USD";
  unit: "per_1m_tokens";
  models: PublicModelPrice[];
};

const decimal = /^\d+(?:\.\d+)?$/;
const isPrice = (value: unknown): value is string | null =>
  value === null || (typeof value === "string" && decimal.test(value));

/** Whether a price table prices an item outside `items`. */
function pricesAnotherItem(value: unknown, items: readonly PriceItem[]): boolean {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).some((key) => !(items as readonly string[]).includes(key));
}

function parsePriceTable(value: unknown, items: readonly PriceItem[]): ModelPrices {
  if (!value || typeof value !== "object") throw new Error("Invalid model prices response");
  const entries = Object.entries(value);
  if (entries.length !== items.length || entries.some(([key, price]) => !items.includes(key as PriceItem) || !isPrice(price))) {
    throw new Error("Invalid model prices response");
  }
  return Object.fromEntries(entries);
}

export function parseModelPrices(data: unknown): PublicModelPrices {
  if (!data || typeof data !== "object" || !("currency" in data) || data.currency !== "USD" ||
    !("unit" in data) || data.unit !== "per_1m_tokens" || !("models" in data) || !Array.isArray(data.models)) {
    throw new Error("Invalid model prices response");
  }
  const ids = new Set<string>();
  const models = data.models.flatMap((model: unknown): PublicModelPrice[] => {
    if (!model || typeof model !== "object" || !("protocol" in model) ||
      typeof model.protocol !== "string" || !model.protocol) {
      throw new Error("Invalid model prices response");
    }
    // A protocol Hive added after this page was built: show the models we know
    // how to describe rather than none at all.
    if (!(PROTOCOLS as readonly string[]).includes(model.protocol)) return [];
    if (!("id" in model) || typeof model.id !== "string" || !model.id || ids.has(model.id) ||
      !("name" in model) || typeof model.name !== "string" || !model.name ||
      !("platform" in model) || typeof model.platform !== "string" || !model.platform ||
      !("kind" in model) || typeof model.kind !== "string" || !model.kind ||
      !("official_input_price" in model) || !isPrice(model.official_input_price) ||
      !("minimum_input_price" in model) || !isPrice(model.minimum_input_price)) {
      throw new Error("Invalid model prices response");
    }
    if (!("cache_mode" in model) || typeof model.cache_mode !== "string" || !model.cache_mode ||
      !("context_window" in model) || (model.context_window !== null &&
        (typeof model.context_window !== "number" || !Number.isSafeInteger(model.context_window) || model.context_window <= 0)) ||
      !("capabilities" in model) || !Array.isArray(model.capabilities) ||
      model.capabilities.some((capability: unknown) => typeof capability !== "string" || !capability) ||
      new Set(model.capabilities).size !== model.capabilities.length ||
      !("official_prices" in model) || !("minimum_prices" in model)) {
      throw new Error("Invalid model prices response");
    }
    // A Hive from before the field existed leaves it out: not known.
    const knowledgeCutoff = "knowledge_cutoff" in model ? model.knowledge_cutoff : null;
    if (knowledgeCutoff !== null && (typeof knowledgeCutoff !== "string" || !isKnowledgeCutoff(knowledgeCutoff))) {
      throw new Error("Invalid model prices response");
    }
    // A cache mode Hive added after this page was built: which cache items the
    // model bills is not known, so its price tables cannot be checked.
    if (!(CACHE_MODES as readonly string[]).includes(model.cache_mode)) return [];
    const cacheMode = model.cache_mode as CacheMode;
    const items = billedItems(cacheMode, model.kind);
    // An item Hive started pricing after this page was built, or one this page
    // does not expect this model to bill. Listing the model without that price
    // would understate what it costs, so it is left out and the rest are shown.
    if (pricesAnotherItem(model.official_prices, items) || pricesAnotherItem(model.minimum_prices, items)) return [];
    const official = parsePriceTable(model.official_prices, items);
    const minimum = model.minimum_prices === null ? null : parsePriceTable(model.minimum_prices, items);
    if (official.input !== model.official_input_price || (minimum?.input ?? null) !== model.minimum_input_price) {
      throw new Error("Invalid model prices response");
    }
    ids.add(model.id);
    return [{
      id: model.id, name: model.name, platform: model.platform,
      official_input_price: model.official_input_price,
      minimum_input_price: model.minimum_input_price,
      protocol: model.protocol as Protocol, kind: model.kind, cache_mode: cacheMode, context_window: model.context_window,
      knowledge_cutoff: knowledgeCutoff,
      capabilities: model.capabilities, official_prices: official, minimum_prices: minimum,
    }];
  });
  return { currency: "USD", unit: "per_1m_tokens", models };
}

export async function fetchModelPrices(baseUrl: string, signal?: AbortSignal): Promise<PublicModelPrice[]> {
  const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/api/public/models`, {
    signal, credentials: "omit",
  });
  if (!response.ok) throw new Error(`Model prices request failed (${response.status})`);
  return parseModelPrices(await response.json()).models;
}

/** Format decimal API prices without rounding a small nonzero amount to zero. */
export function formatInputPrice(price: string): string {
  const negative = price.startsWith("-");
  const [whole, rawFraction = ""] = (negative ? price.slice(1) : price).split(".");
  const fraction = rawFraction.replace(/0+$/, "");
  return `${negative ? "−" : ""}$${whole}${fraction ? `.${fraction}` : ""}`;
}

/** Nearest whole percent saved; null when a meaningful discount is unavailable. */
export function modelSavings(model: Pick<PublicModelPrice, "official_input_price" | "minimum_input_price">): number | null {
  if (model.official_input_price === null || model.minimum_input_price === null) return null;
  const [officialWhole, officialFraction = ""] = model.official_input_price.split(".");
  const [minimumWhole, minimumFraction = ""] = model.minimum_input_price.split(".");
  const scale = Math.max(officialFraction.length, minimumFraction.length);
  const official = BigInt(officialWhole + officialFraction.padEnd(scale, "0"));
  const minimum = BigInt(minimumWhole + minimumFraction.padEnd(scale, "0"));
  if (official === BigInt(0) || minimum >= official) return null;
  const savings = Number(((official - minimum) * BigInt(200) + official) / (official * BigInt(2)));
  return savings > 0 ? savings : null;
}

/**
 * Whole percent saved on input price across `usage`, weighted by each model's tokens.
 * Models without both prices are left out; null without priced usage.
 */
export function weightedSavings(
  models: Pick<PublicModelPrice, "id" | "official_input_price" | "minimum_input_price">[],
  usage: { model: string; tokens: number }[],
): number | null {
  const prices = new Map(models.map((m) => [m.id, m]));
  let official = 0;
  let minimum = 0;
  for (const { model, tokens } of usage) {
    const m = prices.get(model);
    if (!m || m.official_input_price === null || m.minimum_input_price === null) continue;
    official += tokens * Number(m.official_input_price);
    minimum += tokens * Number(m.minimum_input_price);
  }
  if (official === 0) return null;
  const savings = Math.round((1 - minimum / official) * 100);
  return savings > 0 ? savings : null;
}

/** Sorts models with a current quote before those without one; keeps the order otherwise. */
export function offeredFirst(a: Pick<PublicModelPrice, "minimum_prices">, b: Pick<PublicModelPrice, "minimum_prices">): number {
  return Number(a.minimum_prices === null) - Number(b.minimum_prices === null);
}

const PLATFORM_ORDER = ["openai", "anthropic", "google", "zhipu"];

/** Sorts OpenAI models, then Anthropic's, then Google's, then Zhipu's, and any other platform after them; keeps the order otherwise. */
export function platformOrder(a: Pick<PublicModelPrice, "platform">, b: Pick<PublicModelPrice, "platform">): number {
  const rank = (platform: string) => (PLATFORM_ORDER.includes(platform) ? PLATFORM_ORDER.indexOf(platform) : PLATFORM_ORDER.length);
  return rank(a.platform) - rank(b.platform);
}

/**
 * Whether a model with no accounts online says so. Anthropic models are also
 * served through reseller fallback, which has no accounts to count, so their
 * capacity is left blank instead.
 */
export function showsNoSupply(platform: string): boolean {
  return platform !== "anthropic";
}

export function comparePrices(a: string | null, b: string | null): number {
  if (a === null) return b === null ? 0 : 1;
  if (b === null) return -1;
  const [aw, af = ""] = a.split("."), [bw, bf = ""] = b.split(".");
  const scale = Math.max(af.length, bf.length);
  const left = BigInt(aw + af.padEnd(scale, "0")), right = BigInt(bw + bf.padEnd(scale, "0"));
  return left < right ? -1 : left > right ? 1 : 0;
}

function weightedCost(prices: ModelPrices | null, input: number, output: number): string | null {
  if (prices?.input == null || prices.output == null) return null;
  const [iw, inf = ""] = prices.input.split("."), [ow, outf = ""] = prices.output.split(".");
  const scale = Math.max(inf.length, outf.length);
  const total = BigInt(iw + inf.padEnd(scale, "0")) * BigInt(input) + BigInt(ow + outf.padEnd(scale, "0")) * BigInt(output);
  if (!scale) return String(total);
  const value = String(total).padStart(scale + 1, "0");
  return `${value.slice(0, -scale)}.${value.slice(-scale)}`;
}

/**
 * Whether input and output tokens alone say what a model costs. An image
 * model bills the images it outputs at a price of their own, so an estimate
 * from those two would leave out most of the bill.
 */
export function estimatesFromTokens(model: Pick<PublicModelPrice, "kind">): boolean {
  return model.kind !== "image";
}

export function estimateModelCost(model: PublicModelPrice, input: number, output: number) {
  return {
    official: weightedCost(model.official_prices, input, output),
    minimum: weightedCost(model.minimum_prices, input, output),
  };
}

export function priceDifference(a: string, b: string): string {
  const [aw, af = ""] = a.split("."), [bw, bf = ""] = b.split(".");
  const scale = Math.max(af.length, bf.length);
  const units = BigInt(aw + af.padEnd(scale, "0")) - BigInt(bw + bf.padEnd(scale, "0"));
  const negative = units < BigInt(0);
  const value = String(negative ? -units : units).padStart(scale + 1, "0");
  return `${negative ? "-" : ""}${scale ? `${value.slice(0, -scale)}.${value.slice(-scale)}` : value}`;
}

export function formatContextWindow(tokens: number | null): string {
  if (tokens === null) return "—";
  if (tokens >= 1_000_000 && tokens % 1_000_000 === 0) return `${tokens / 1_000_000}M`;
  // 1,050,000 reads as 1.05M, not 1050K.
  if (tokens >= 1_000_000 && tokens % 10_000 === 0) return `${tokens / 1_000_000}M`;
  if (tokens >= 1_000 && tokens % 1_000 === 0) return `${tokens / 1_000}K`;
  return tokens.toLocaleString("en-US");
}

const KNOWLEDGE_CUTOFF = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/;

/** A real calendar day "YYYY-MM-DD", or a month "YYYY-MM". */
function isKnowledgeCutoff(value: string): boolean {
  const match = KNOWLEDGE_CUTOFF.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), match[3] === undefined ? 1 : Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** The cutoff in the reader's language, no more precise than the vendor gave it: "May 18, 2026" or "Jun 2026". */
export function formatKnowledgeCutoff(value: string, locale: string): string {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day ?? 1));
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", year: "numeric", month: "short", ...(day === undefined ? {} : { day: "numeric" }) }).format(date);
}

export function platformColor(platform: string): string {
  return platform === "anthropic" ? "#C8F031" : platform === "openai" ? "#F2F2EE" : platform === "zhipu" ? "#5E9ED6" : "#8A8D92";
}

export function modelPlatformLabel(platform: string): string {
  const labels: Record<string, string> = { anthropic: "Anthropic", openai: "OpenAI", google: "Google", zhipu: "Zhipu" };
  return Object.hasOwn(labels, platform) ? labels[platform] : platform;
}

/** A request to try `model` through the API Hive serves it on, as the docs show it. */
export function quickStartCurl(model: Pick<PublicModelPrice, "id" | "protocol"> & Partial<Pick<PublicModelPrice, "kind">>): string {
  switch (model.protocol) {
    case "messages":
      return [
        "curl https://api.tokhive.ai/anthropic/v1/messages \\",
        '  -H "x-api-key: $HIVE_API_KEY" \\',
        '  -H "anthropic-version: 2023-06-01" \\',
        `  -d '{"model":"${model.id}","max_tokens":1024,"messages":[…]}'`,
      ].join("\n");
    case "gemini":
      if (model.kind === "image") {
        return [
          `curl https://api.tokhive.ai/gemini/v1beta/models/${model.id}:generateContent \\`,
          '  -H "x-goog-api-key: $HIVE_API_KEY" \\',
          `  -d '{"contents":[…],"generationConfig":{"responseModalities":["TEXT","IMAGE"]}}'`,
        ].join("\n");
      }
      return [
        `curl https://api.tokhive.ai/gemini/v1beta/models/${model.id}:generateContent \\`,
        '  -H "x-goog-api-key: $HIVE_API_KEY" \\',
        `  -d '{"contents":[…]}'`,
      ].join("\n");
    case "responses":
      if (model.kind === "image") {
        return [
          "curl https://api.tokhive.ai/v1/images/generations \\",
          '  -H "Authorization: Bearer $HIVE_API_KEY" \\',
          `  -d '{"model":"${model.id}","prompt":"…"}'`,
        ].join("\n");
      }
      return [
        "curl https://api.tokhive.ai/v1/chat/completions \\",
        '  -H "Authorization: Bearer $HIVE_API_KEY" \\',
        `  -d '{"model":"${model.id}","messages":[…]}'`,
      ].join("\n");
    case "compat":
      return [
        "curl https://api.tokhive.ai/v1/responses \\",
        '  -H "Authorization: Bearer $HIVE_API_KEY" \\',
        `  -d '{"model":"${model.id}","input":[…]}'`,
      ].join("\n");
  }
}
