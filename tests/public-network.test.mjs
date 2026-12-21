import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createMockServer } from "../mock/server.mjs";
import fixture from "../mock/network.json" with { type: "json" };
import requestsFixture from "../mock/network-requests.json" with { type: "json" };
import {
  FALLBACK_VENDOR_COLOR, fetchNetworkRequests, fetchPublicNetwork, formatDuration, formatTokens, mergeRequests,
  NET_VENDOR_COLORS, parseNetworkRequests, parsePublicNetwork, planLabel, servesGoogle, shownVendors, usageTokens,
  vendorColor, vendorName, verifiedShare,
} from "../lib/public-network.ts";

async function start(t, scenario = "default") {
  const server = createMockServer({ scenario });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return `http://127.0.0.1:${server.address().port}`;
}

test("network client reads the public contract, empty markets and errors", async (t) => {
  const base = await start(t);
  assert.deepEqual(await fetchPublicNetwork(`${base}/`), fixture);
  assert.deepEqual(await fetchNetworkRequests(base), requestsFixture.requests);
  const empty = await fetchPublicNetwork(await start(t, "empty"));
  assert.equal(empty.supply.providers, 0);
  assert.equal(empty.traffic.first_output_p50_ms, null);
  assert.equal(empty.usage["30d"].length, 30);
  assert.deepEqual(await fetchNetworkRequests(await start(t, "empty")), []);
  const unavailable = await fetchPublicNetwork(await start(t, "unavailable"));
  assert.ok(unavailable.models.every((model) => model.capacity_free_pct === null));
  assert.equal(unavailable.traffic.tokens_24h, fixture.traffic.tokens_24h);
  const failed = await start(t, "error");
  await assert.rejects(fetchPublicNetwork(failed), /503/);
  await assert.rejects(fetchNetworkRequests(failed), /503/);
});

test("network responses with empty vendors, bad counts, or short series are refused", () => {
  assert.throws(() => parsePublicNetwork({ ...fixture, models: [{ ...fixture.models[0], vendor: "" }] }), /Invalid/);
  assert.throws(() => parsePublicNetwork({ ...fixture, usage: { ...fixture.usage, "7d": fixture.usage["7d"].slice(1) } }), /Invalid/);
  assert.throws(() => parsePublicNetwork({ ...fixture, provider_earnings_usd: "-1" }), /Invalid/);
  assert.throws(
    () => parsePublicNetwork({
      ...fixture,
      usage: { ...fixture.usage, "24h": fixture.usage["24h"].map((p, i) => (i === 0 ? { ...p, zhipu: -5 } : p)) },
    }),
    /Invalid/,
  );
});

test("zhipu and future vendors are accepted without breaking network or live data", () => {
  const withZhipuAndFuture = parsePublicNetwork({
    ...fixture,
    usage: Object.fromEntries(Object.entries(fixture.usage).map(([range, points]) => [
      range,
      points.map((point, i) => ({
        ...point,
        zhipu: range === "24h" && i === 0 ? 161334 : 0,
        mistral: range === "7d" && i === 0 ? 4200 : 0,
      })),
    ])),
    models: [
      ...fixture.models,
      { model: "glm-5.4", vendor: "zhipu", tokens: 161334, capacity_free_pct: null },
      { model: "mistral-large", vendor: "mistral", tokens: 4200, capacity_free_pct: 50 },
    ],
    attestations: {
      ...fixture.attestations,
      recent: [
        ...fixture.attestations.recent,
        { receipt: "abc123", model: "glm-5.4", vendor: "zhipu", upstream: "open.bigmodel.cn", signed_at: "2026-12-21T09:39:14Z" },
      ],
    },
  });
  assert.equal(usageTokens(withZhipuAndFuture.usage["24h"][0], "zhipu"), 161334);
  assert.equal(usageTokens(withZhipuAndFuture.usage["7d"][0], "mistral"), 4200);
  assert.equal(usageTokens(withZhipuAndFuture.usage["24h"][0], "missing"), 0);
  assert.deepEqual(shownVendors(withZhipuAndFuture), ["anthropic", "openai", "zhipu", "mistral"]);
  assert.equal(vendorName("zhipu"), "Zhipu");
  assert.equal(vendorName("mistral"), "Mistral");
  assert.equal(vendorColor("zhipu"), NET_VENDOR_COLORS.zhipu);
  assert.equal(vendorColor("mistral"), FALLBACK_VENDOR_COLOR);
  assert.equal(planLabel("zhipu", "pro"), "Zhipu Pro");

  const reqs = parseNetworkRequests({
    requests: [{ id: 99, model: "glm-5.4", vendor: "zhipu", tokens: 500, duration_ms: 1200, finished_at: "2026-12-21T09:39:14Z" }],
  });
  assert.equal(reqs[0].vendor, "zhipu");
});

test("Google is named only once the network serves it", () => {
  const quiet = parsePublicNetwork(fixture);
  assert.equal(servesGoogle(quiet), false);
  assert.deepEqual(shownVendors(quiet), ["anthropic", "openai"]);
  assert.deepEqual(shownVendors(null), ["anthropic", "openai"]);

  const withUsage = (google) => Object.fromEntries(Object.entries(fixture.usage).map(([range, points]) => [
    range,
    points.map((point, i) => ({ ...point, google: range === "30d" && i === 0 ? google : 0 })),
  ]));
  const used = parsePublicNetwork({ ...fixture, usage: withUsage(1200) });
  assert.equal(servesGoogle(used), true);
  assert.deepEqual(shownVendors(used), ["anthropic", "openai", "google"]);
  const serving = parsePublicNetwork({
    ...fixture,
    models: [...fixture.models, { model: "gemini-4-argon", vendor: "google", tokens: 900, capacity_free_pct: 58 }],
  });
  assert.equal(servesGoogle(serving), true);
});

test("a Hive without a google series reads as none", () => {
  const older = {
    ...fixture,
    usage: Object.fromEntries(Object.entries(fixture.usage).map(([range, points]) => [
      range,
      points.map((point) => ({ start: point.start, openai: point.openai, anthropic: point.anthropic })),
    ])),
  };
  assert.ok(parsePublicNetwork(older).usage["30d"].every((point) => point.google === 0));
  assert.equal(planLabel("google", "pro"), "Google AI Pro");
  assert.equal(planLabel("google", "ultra"), "Google AI Ultra");
});

test("the feed keeps the newest unique requests", () => {
  const [a, b, c] = requestsFixture.requests;
  assert.deepEqual(mergeRequests([b, c], [a, b], 2).map((r) => r.id), [a.id, b.id]);
});

test("network figures are formatted for the page", () => {
  assert.equal(formatTokens(9_810_000_000), "9.81B");
  assert.equal(formatTokens(100_000_000), "100M");
  assert.equal(formatTokens(201_400_000), "201M");
  assert.equal(formatTokens(10_000), "10K");
  assert.equal(formatTokens(950), "950");
  assert.equal(formatDuration(850), "850ms");
  assert.equal(formatDuration(6372), "6.4s");
  assert.equal(formatDuration(72_400), "1m 12s");
  assert.equal(planLabel("openai", "prolite"), "ChatGPT Pro Lite");
  assert.equal(planLabel("claude", "max"), "Claude Max");
  assert.equal(planLabel("openai", ""), "ChatGPT (plan unknown)");
  assert.equal(verifiedShare(35894, 54), "99.85%");
  assert.equal(verifiedShare(10, 0), "100%");
  assert.equal(verifiedShare(999999, 1), "99.99%");
  assert.equal(verifiedShare(0, 0), null);
});

test("average saving is weighted by usage and skips unpriced models", async () => {
  const { weightedSavings } = await import("../lib/public-models.ts");
  const models = [
    { id: "big", official_input_price: "10", minimum_input_price: "1" },
    { id: "small", official_input_price: "2", minimum_input_price: "1.5" },
    { id: "unpriced", official_input_price: "5", minimum_input_price: null },
  ];
  assert.equal(weightedSavings(models, [{ model: "big", tokens: 1 }, { model: "small", tokens: 10 }, { model: "unpriced", tokens: 100 }]), 47);
  assert.equal(weightedSavings(models, [{ model: "unpriced", tokens: 100 }]), null);
  assert.equal(weightedSavings(models, []), null);
});
