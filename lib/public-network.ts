export type NetVendor = string;
export type UsageRange = "24h" | "7d" | "30d";
export type UsagePoint = { start: string; openai: number; anthropic: number; google: number; [vendor: string]: string | number };
export type NetworkModel = { model: string; vendor: NetVendor; tokens: number; capacity_free_pct: number | null };
export type NetworkPlan = { platform: string; plan: string; accounts: number };
export type NetworkCapacity = { model: string; free_pct: number };
export type NetworkRecent = { receipt: string; model: string; vendor: NetVendor; upstream: string; signed_at: string };
export type PublicNetwork = {
  as_of: string;
  timezone: "UTC";
  supply: { providers: number; serving: number; idle: number };
  traffic: {
    tokens_24h: number;
    tokens_previous_24h: number;
    requests_24h: number;
    requests_peak_hour: number;
    first_output_p50_ms: number | null;
  };
  provider_earnings_usd: string;
  usage: Record<UsageRange, UsagePoint[]>;
  models: NetworkModel[];
  plans: NetworkPlan[];
  /** Free concurrency now, for every model with online supply. */
  capacity: NetworkCapacity[];
  attestations: { verified_30d: number; failed_30d: number; measurement: string; recent: NetworkRecent[] };
};
export type NetworkRequest = {
  id: number;
  model: string;
  vendor: NetVendor;
  tokens: number;
  duration_ms: number;
  finished_at: string;
};

const CORE_VENDORS: NetVendor[] = ["anthropic", "openai"];
export const VENDORS: NetVendor[] = ["anthropic", "openai", "google", "zhipu"];
export const VENDOR_NAMES: Record<string, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  google: "Google",
  zhipu: "Zhipu",
};
export const NET_VENDOR_COLORS: Record<string, string> = {
  anthropic: "#C8F031",
  openai: "#F2F2EE",
  google: "#8A8D92",
  zhipu: "#5E9ED6",
};
export const FALLBACK_VENDOR_COLOR = "#6E7278";
export const RANGE_POINTS: Record<UsageRange, number> = { "24h": 24, "7d": 7, "30d": 30 };

export function vendorName(v: NetVendor): string {
  return Object.hasOwn(VENDOR_NAMES, v) ? VENDOR_NAMES[v] : v.charAt(0).toUpperCase() + v.slice(1);
}

export function vendorColor(v: NetVendor): string {
  return Object.hasOwn(NET_VENDOR_COLORS, v) ? NET_VENDOR_COLORS[v] : FALLBACK_VENDOR_COLOR;
}

export function usageTokens(point: UsagePoint, v: NetVendor): number {
  const value = point[v];
  return typeof value === "number" ? value : 0;
}

export function servesVendor(data: PublicNetwork | null, v: NetVendor): boolean {
  if (!data) return false;
  return data.models.some((m) => m.vendor === v) || Object.values(data.usage).some((points) => points.some((p) => usageTokens(p, v) > 0));
}

/** Whether the network has served Google models in the last 30 days or serves them now. */
export function servesGoogle(data: PublicNetwork | null): boolean {
  return servesVendor(data, "google");
}

/** The vendors to name in filters and legends: core vendors always, plus any other vendor the network currently serves. */
export function shownVendors(data: PublicNetwork | null): NetVendor[] {
  if (!data) return [...CORE_VENDORS];
  const extras = new Set<NetVendor>();
  for (const m of data.models) {
    if (!CORE_VENDORS.includes(m.vendor)) extras.add(m.vendor);
  }
  for (const points of Object.values(data.usage)) {
    for (const p of points) {
      for (const [key, value] of Object.entries(p)) {
        if (key !== "start" && typeof value === "number" && value > 0 && !CORE_VENDORS.includes(key)) extras.add(key);
      }
    }
  }
  const known = VENDORS.filter((v) => !CORE_VENDORS.includes(v) && extras.has(v));
  const unknown = [...extras].filter((v) => !VENDORS.includes(v)).sort();
  return [...CORE_VENDORS, ...known, ...unknown];
}

const invalid = (): never => {
  throw new Error("Invalid network response");
};
const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : invalid();
const count = (value: unknown): number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : invalid();
const text = (value: unknown): string => (typeof value === "string" ? value : invalid());
const time = (value: unknown): string =>
  typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : invalid();
const vendor = (value: unknown): NetVendor => (typeof value === "string" && value.length > 0 ? value : invalid());
const list = <T>(value: unknown, item: (value: unknown) => T): T[] => (Array.isArray(value) ? value.map(item) : invalid());

export function parsePublicNetwork(value: unknown): PublicNetwork {
  const data = record(value);
  if (data.timezone !== "UTC") invalid();
  const supply = record(data.supply);
  const traffic = record(data.traffic);
  const usage = record(data.usage);
  const attestations = record(data.attestations);
  const earnings = text(data.provider_earnings_usd);
  if (!/^\d+(?:\.\d{1,9})?$/.test(earnings)) invalid();
  const series = (range: UsageRange): UsagePoint[] => {
    const points = list(usage[range], (raw) => {
      const p = record(raw);
      // Hive releases before Google supply report no google series.
      const point: UsagePoint = {
        start: time(p.start), openai: count(p.openai), anthropic: count(p.anthropic),
        google: p.google === undefined ? 0 : count(p.google),
      };
      for (const [key, value] of Object.entries(p)) {
        if (key === "start" || key === "openai" || key === "anthropic" || key === "google") continue;
        point[key] = count(value);
      }
      return point;
    });
    return points.length === RANGE_POINTS[range] ? points : invalid();
  };
  return {
    as_of: time(data.as_of),
    timezone: "UTC",
    supply: { providers: count(supply.providers), serving: count(supply.serving), idle: count(supply.idle) },
    traffic: {
      tokens_24h: count(traffic.tokens_24h),
      tokens_previous_24h: count(traffic.tokens_previous_24h),
      requests_24h: count(traffic.requests_24h),
      requests_peak_hour: count(traffic.requests_peak_hour),
      first_output_p50_ms: traffic.first_output_p50_ms === null ? null : count(traffic.first_output_p50_ms),
    },
    provider_earnings_usd: earnings,
    usage: { "24h": series("24h"), "7d": series("7d"), "30d": series("30d") },
    models: list(data.models, (raw) => {
      const m = record(raw);
      const free = m.capacity_free_pct === null ? null : count(m.capacity_free_pct);
      return { model: text(m.model), vendor: vendor(m.vendor), tokens: count(m.tokens), capacity_free_pct: free };
    }),
    plans: list(data.plans, (raw) => {
      const p = record(raw);
      return { platform: text(p.platform), plan: text(p.plan), accounts: count(p.accounts) };
    }),
    // Older Hive releases do not report capacity yet.
    capacity: data.capacity === undefined ? [] : list(data.capacity, (raw) => {
      const c = record(raw);
      const free = count(c.free_pct);
      return { model: text(c.model), free_pct: free <= 100 ? free : invalid() };
    }),
    attestations: {
      verified_30d: count(attestations.verified_30d),
      failed_30d: count(attestations.failed_30d),
      measurement: text(attestations.measurement),
      recent: list(attestations.recent, (raw) => {
        const r = record(raw);
        return { receipt: text(r.receipt), model: text(r.model), vendor: vendor(r.vendor), upstream: text(r.upstream), signed_at: time(r.signed_at) };
      }),
    },
  };
}

export function parseNetworkRequests(value: unknown): NetworkRequest[] {
  return list(record(value).requests, (raw) => {
    const r = record(raw);
    return {
      id: count(r.id), model: text(r.model), vendor: vendor(r.vendor), tokens: count(r.tokens),
      duration_ms: count(r.duration_ms), finished_at: time(r.finished_at),
    };
  });
}

async function get(baseUrl: string, path: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(`${baseUrl.replace(/\/+$/, "")}${path}`, { signal, credentials: "omit" });
  if (!response.ok) throw new Error(`Network request failed (${response.status})`);
  return response.json();
}

export async function fetchPublicNetwork(baseUrl: string, signal?: AbortSignal): Promise<PublicNetwork> {
  return parsePublicNetwork(await get(baseUrl, "/api/public/network", signal));
}

export async function fetchNetworkRequests(baseUrl: string, signal?: AbortSignal): Promise<NetworkRequest[]> {
  return parseNetworkRequests(await get(baseUrl, "/api/public/network/requests", signal));
}

/** Newest first, without duplicates, at most `limit` rows. */
export function mergeRequests(current: NetworkRequest[], incoming: NetworkRequest[], limit: number): NetworkRequest[] {
  const seen = new Set<number>();
  return [...incoming, ...current]
    .filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)))
    .sort((a, b) => b.id - a.id)
    .slice(0, limit);
}

/** 1234 → "1.2K", 9_810_000_000 → "9.81B". */
export function formatTokens(n: number): string {
  const tiers: [string, number][] = [["T", 1e12], ["B", 1e9], ["M", 1e6], ["K", 1e3]];
  for (const [label, size] of tiers) {
    if (n >= size) {
      const v = n / size;
      if (v >= 100) return v.toFixed(0) + label;
      return (v >= 10 ? v.toFixed(1) : v.toFixed(2)).replace(/\.?0+$/, "") + label;
    }
  }
  return String(n);
}

/** Milliseconds → "850ms", "6.4s", "1m 12s". */
export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

/** Elapsed time since `at`, as of `now`, in its largest whole unit: 12 s, 5 m, 3 h or 2 d. */
export function elapsed(at: string, now: number): { unit: "s" | "m" | "h" | "d"; count: number } {
  const s = Math.max(0, Math.round((now - Date.parse(at)) / 1000));
  if (s < 60) return { unit: "s", count: s };
  if (s < 3600) return { unit: "m", count: Math.floor(s / 60) };
  if (s < 86_400) return { unit: "h", count: Math.floor(s / 3600) };
  return { unit: "d", count: Math.floor(s / 86_400) };
}

const PLAN_NAMES: Record<string, string> = {
  free: "Free", go: "Go", plus: "Plus", pro: "Pro", prolite: "Pro Lite", promax: "Pro Max", max: "Max",
  team: "Team", business: "Business", enterprise: "Enterprise", edu: "Edu",
};

/** "openai" + "prolite" → "ChatGPT Pro Lite", "google" + "pro" → "Google AI Pro"; Claude Max is not split into 5x and 20x. */
export function planLabel(platform: string, plan: string, unknown = "plan unknown"): string {
  const products: Record<string, string> = { openai: "ChatGPT", claude: "Claude", google: "Google AI", zhipu: "Zhipu" };
  const product = Object.hasOwn(products, platform) ? products[platform] : platform;
  if (!plan) return `${product} (${unknown})`;
  return `${product} ${PLAN_NAMES[plan] ?? plan.charAt(0).toUpperCase() + plan.slice(1)}`;
}

/** The pinned TEE image, shortened like a digest: "snp-app:b02d…69a8". */
export function shortMeasurement(m: string): string {
  if (!m) return "—";
  return m.length > 20 ? `${m.slice(0, 12)}…${m.slice(-4)}` : m;
}

/** Share of all verified receipts, e.g. "99.85%"; null without receipts. */
export function verifiedShare(verified: number, failed: number): string | null {
  const total = verified + failed;
  if (total === 0) return null;
  const pct = (verified / total) * 100;
  return (failed > 0 && pct >= 99.995 ? "99.99" : pct.toFixed(2).replace(/\.?0+$/, "")) + "%";
}
