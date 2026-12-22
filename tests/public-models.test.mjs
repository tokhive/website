import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createMockServer } from "../mock/server.mjs";
import fixture from "../mock/models.json" with { type: "json" };
import { comparePrices, estimateModelCost, estimatesFromTokens, fetchModelPrices, formatContextWindow, formatInputPrice, formatKnowledgeCutoff, modelPlatformLabel, modelSavings, offeredFirst, parseModelPrices, platformOrder, priceDifference, quickStartCurl, showsNoSupply } from "../lib/public-models.ts";

async function start(t, scenario) {
  const server = createMockServer({ scenario });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  return `http://127.0.0.1:${server.address().port}`;
}

test("homepage client loads the Hive mock contract including nullable prices", async (t) => {
  const base = await start(t, "default");
  assert.deepEqual(await fetchModelPrices(`${base}/`), fixture.models);
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(fetchModelPrices(base, controller.signal), { name: "AbortError" });
});

test("homepage client supports empty and unavailable results and rejects a 503", async (t) => {
  const empty = await start(t, "empty");
  assert.deepEqual(await fetchModelPrices(empty), []);
  const unavailable = await start(t, "unavailable");
  const models = await fetchModelPrices(unavailable);
  assert.equal(models.length, fixture.models.length);
  assert.ok(models.every((model) => model.minimum_input_price === null && modelSavings(model) === null));
  const error = await start(t, "error");
  await assert.rejects(fetchModelPrices(error), /503/);
});

const imageModel = (body) => body.models.find((model) => model.kind === "image");

test("invalid API data cannot silently display incorrect prices", () => {
  for (const change of [
    (body) => { body.currency = "EUR"; },
    (body) => { body.unit = "per_token"; },
    (body) => { body.models = null; },
    (body) => { body.models.push(body.models[0]); },
    (body) => { body.models[0].minimum_input_price = 0.45; },
    (body) => { body.models[0].minimum_input_price = "-1"; },
    (body) => { body.models[0].official_input_price = "NaN"; },
    (body) => { body.models[0].official_prices.output = 15; },
    (body) => { body.models[0].minimum_prices.input = "100"; },
    (body) => { body.models[0].context_window = -1; },
    (body) => { body.models[0].capabilities = ["coding", "coding"]; },
    (body) => { delete body.models[0].official_prices.cache_read; },
    (body) => { delete body.models[0].protocol; },
    (body) => { body.models[0].protocol = ""; },
    (body) => { delete body.models[0].kind; },
    (body) => { body.models[0].kind = ""; },
    (body) => { delete body.models[0].cache_mode; },
    (body) => { body.models[0].cache_mode = ""; },
    (body) => { body.models[0].cache_mode = 1; },
    (body) => { delete imageModel(body).official_prices.output_image; },
    (body) => { delete imageModel(body).minimum_prices.output_image; },
    (body) => { imageModel(body).minimum_prices.output_image = 51; },
  ]) {
    const body = structuredClone(fixture);
    change(body);
    assert.throws(() => parseModelPrices(body), /Invalid model prices response/);
  }
});

test("model metadata can be unknown and monthly estimates use both token prices exactly", () => {
  const body = structuredClone(fixture);
  body.models[0].context_window = null;
  body.models[0].capabilities = [];
  const unknown = parseModelPrices(body).models[0];
  assert.equal(unknown.context_window, null);
  assert.deepEqual(unknown.capabilities, []);
  assert.equal(formatContextWindow(null), "—");
  assert.equal(formatContextWindow(200000), "200K");
  assert.equal(formatContextWindow(1000000), "1M");
  assert.equal(formatContextWindow(1050000), "1.05M");
  assert.equal(formatContextWindow(1048576), "1,048,576");
  const model = structuredClone(fixture.models[0]);
  model.official_prices = { input: "3.000000001", output: "15" };
  model.minimum_prices = { input: "0.33000000011", output: "1.65" };
  const estimate = estimateModelCost(model, 300, 60);
  assert.equal(formatInputPrice(estimate.official), "$1800.0000003");
  assert.equal(formatInputPrice(estimate.minimum), "$198.000000033");
  assert.equal(formatInputPrice(priceDifference(estimate.official, estimate.minimum)), "$1602.000000267");
  assert.equal(estimateModelCost({ ...model, minimum_prices: null }, 300, 60).minimum, null);
  assert.equal(estimateModelCost({ ...model, minimum_prices: { input: "0", output: "0" } }, 300, 60).minimum, "0");
  assert.equal(formatInputPrice(priceDifference("1", "2")), "−$1");
  assert.equal(comparePrices("0", "0.00000000001"), -1);
  assert.equal(comparePrices(null, "0"), 1);
});

test("a knowledge cutoff keeps the vendor's precision and a Hive without the field reads as unknown", () => {
  const body = structuredClone(fixture);
  assert.equal(parseModelPrices(body).models[0].knowledge_cutoff, "2025-02");
  body.models[0].knowledge_cutoff = "2026-05-18";
  body.models[1].knowledge_cutoff = null;
  delete body.models[2].knowledge_cutoff;
  const [day, unknown, older] = parseModelPrices(body).models;
  assert.equal(day.knowledge_cutoff, "2026-05-18");
  assert.equal(unknown.knowledge_cutoff, null);
  assert.equal(older.knowledge_cutoff, null);
  for (const value of ["2026", "2026-13", "2026-02-30", "May 2026", "2026-05-18T00:00:00Z", 202605, ""]) {
    const invalid = structuredClone(fixture);
    invalid.models[0].knowledge_cutoff = value;
    assert.throws(() => parseModelPrices(invalid), /Invalid model prices response/, String(value));
  }
  assert.equal(formatKnowledgeCutoff("2026-05-18", "en"), "May 18, 2026");
  assert.equal(formatKnowledgeCutoff("2026-06", "en"), "Jun 2026");
  assert.equal(formatKnowledgeCutoff("2026-06", "zh"), "2026年6月");
  assert.equal(formatKnowledgeCutoff("2026-05-18", "zh"), "2026年5月18日");
});

test("display keeps tiny decimal prices and computes discounts without float rounding", () => {
  assert.equal(formatInputPrice("3.000000000"), "$3");
  assert.equal(formatInputPrice("0.33000000011"), "$0.33000000011");
  assert.equal(formatInputPrice("0.00000000001"), "$0.00000000001");
  assert.equal(formatInputPrice("0.000000000"), "$0");
  const model = (official, minimum) => ({ official_input_price: official, minimum_input_price: minimum });
  assert.equal(modelSavings(model("3.000000001", "0.33000000011")), 89);
  assert.equal(modelSavings(model("3", "0")), 100);
  assert.equal(modelSavings(model("0", "0")), null);
  assert.equal(modelSavings(model("3", null)), null);
  assert.equal(modelSavings(model(null, "1")), null);
  assert.equal(modelSavings(model("3", "4")), null);
  assert.equal(modelSavings(model("100", "99.500000000000000000000000001")), null);
  assert.equal(modelSavings(model("100", "99.499999999999999999999999999")), 1);
  assert.equal(modelPlatformLabel("openai"), "OpenAI");
  assert.equal(modelPlatformLabel("new-platform"), "new-platform");
  assert.equal(modelPlatformLabel("constructor"), "constructor");
});

test("models without a current quote sort after offered ones and keep their order", () => {
  const models = [
    { id: "claude-a", minimum_prices: null },
    { id: "gpt-a", minimum_prices: { input: "0.2" } },
    { id: "claude-b", minimum_prices: null },
    { id: "gpt-b", minimum_prices: { input: "0.1" } },
  ];
  assert.deepEqual([...models].sort(offeredFirst).map((m) => m.id), ["gpt-a", "gpt-b", "claude-a", "claude-b"]);
});

test("OpenAI models sort before Anthropic ones, other platforms last, keeping their order", () => {
  const models = [
    { id: "claude-b", platform: "anthropic" },
    { id: "gemini-a", platform: "google" },
    { id: "gpt-b", platform: "openai" },
    { id: "claude-a", platform: "anthropic" },
    { id: "gpt-a", platform: "openai" },
  ];
  assert.deepEqual([...models].sort(platformOrder).map((m) => m.id), ["gpt-b", "gpt-a", "claude-b", "claude-a", "gemini-a"]);
});

test("only Anthropic models leave missing capacity blank", () => {
  assert.equal(showsNoSupply("openai"), true);
  assert.equal(showsNoSupply("google"), true);
  assert.equal(showsNoSupply("anthropic"), false);
});

test("Gemini models are listed and a protocol added after the page was built leaves only its models out", () => {
  const gemini = parseModelPrices(fixture).models.find((model) => model.protocol === "gemini");
  assert.equal(gemini?.platform, "google");
  const body = structuredClone(fixture);
  body.models.push({ id: "future-model", protocol: "realtime", prices: "in a shape this page has never seen" });
  assert.deepEqual(parseModelPrices(body).models.map((model) => model.id), fixture.models.map((model) => model.id));
});

test("an image model lists the price of the image tokens it outputs", () => {
  const models = parseModelPrices(fixture).models;
  const image = models.find((model) => model.id === "gemini-nano-banana-3");
  assert.equal(image.kind, "image");
  assert.deepEqual(image.official_prices, { input: "1.5", output: "7.5", output_image: "30" });
  assert.deepEqual(image.minimum_prices, { input: "1.275", output: "6.375", output_image: "25.5" });
  assert.deepEqual(models.filter((model) => model.kind === "image").map((model) => model.id), ["gemini-3.1-flash-image", "gemini-nano-banana-3"]);
  assert.ok(models.filter((model) => model.kind !== "image").every((model) => !Object.hasOwn(model.official_prices, "output_image")));

  // Beside the cache items of its cache mode, and with nobody offering it.
  const body = structuredClone(fixture);
  const cached = imageModel(body);
  cached.cache_mode = "read";
  cached.official_prices.cache_read = "0.05";
  cached.minimum_prices = null;
  cached.minimum_input_price = null;
  const parsed = parseModelPrices(body).models.find((model) => model.id === cached.id);
  assert.deepEqual(parsed.official_prices, { input: "0.5", output: "3", output_image: "60", cache_read: "0.05" });
  assert.equal(parsed.minimum_prices, null);

  // Its images are most of the bill, which the calculator's two token counts cannot express.
  assert.equal(estimatesFromTokens(image), false);
  assert.equal(estimatesFromTokens(models.find((model) => model.id === "gpt-5")), true);
});

test("a price item this page does not expect leaves only its model out", () => {
  const text = (body) => body.models.find((model) => model.id === "gpt-5");
  for (const [pick, change] of [
    // An item Hive added after the page was built, in either table or only one.
    [text, (model) => { model.official_prices.input_audio = "10"; model.minimum_prices.input_audio = "9"; }],
    [text, (model) => { model.official_prices.input_audio = "10"; }],
    [text, (model) => { model.minimum_prices.input_audio = "9"; }],
    // Its price need not have a shape this page knows.
    [text, (model) => { model.official_prices.tiers = [{ above_tokens: 200000, input: "2.5" }]; }],
    // A known item on a model that does not bill it.
    [text, (model) => { model.official_prices.output_image = "30"; model.minimum_prices.output_image = "25.5"; }],
    [text, (model) => { model.official_prices.cache_write_5m = "1.25"; }],
    [imageModel, (model) => { model.kind = "video"; }],
  ]) {
    const body = structuredClone(fixture);
    const model = pick(body);
    change(model);
    assert.deepEqual(
      parseModelPrices(body).models.map((parsed) => parsed.id),
      fixture.models.map((listed) => listed.id).filter((id) => id !== model.id),
    );
  }
});

test("a cache mode added after the page was built leaves only its model out", () => {
  for (const change of [
    // Whichever cache items it bills, known ones or new ones.
    (model) => { model.cache_mode = "read_write_24h"; },
    (model) => { model.cache_mode = "read_write_24h"; model.official_prices.cache_write_24h = "6"; model.minimum_prices.cache_write_24h = "5.4"; },
    (model) => { model.cache_mode = "implicit"; delete model.official_prices.cache_read; delete model.minimum_prices.cache_read; },
  ]) {
    const body = structuredClone(fixture);
    const model = body.models.find((listed) => listed.cache_mode !== "none" && listed.minimum_prices !== null);
    change(model);
    assert.deepEqual(
      parseModelPrices(body).models.map((parsed) => parsed.id),
      fixture.models.map((listed) => listed.id).filter((id) => id !== model.id),
    );
  }
});

test("quick start calls each model through the API Hive serves it on", () => {
  const messages = quickStartCurl({ id: "claude-sonnet-4", protocol: "messages" });
  assert.match(messages, /^curl https:\/\/api\.tokhive\.ai\/anthropic\/v1\/messages /);
  assert.match(messages, /x-api-key: \$HIVE_API_KEY/);
  assert.match(messages, /"model":"claude-sonnet-4","max_tokens":/);
  const gemini = quickStartCurl({ id: "gemini-3.8-flash", protocol: "gemini" });
  assert.match(gemini, /^curl https:\/\/api\.tokhive\.ai\/gemini\/v1beta\/models\/gemini-3\.8-flash:generateContent /);
  assert.match(gemini, /x-goog-api-key: \$HIVE_API_KEY/);
  const geminiImage = quickStartCurl({ id: "gemini-nano-banana-3", protocol: "gemini", kind: "image" });
  assert.match(geminiImage, /^curl https:\/\/api\.tokhive\.ai\/gemini\/v1beta\/models\/gemini-nano-banana-3:generateContent /);
  assert.match(geminiImage, /"responseModalities":\["TEXT","IMAGE"\]/);
  const responses = quickStartCurl({ id: "o3", protocol: "responses" });
  assert.match(responses, /^curl https:\/\/api\.tokhive\.ai\/v1\/chat\/completions /);
  assert.match(responses, /"model":"o3"/);
  const openaiImage = quickStartCurl({ id: "gpt-image-2-codex", protocol: "responses", kind: "image" });
  assert.match(openaiImage, /^curl https:\/\/api\.tokhive\.ai\/v1\/images\/generations /);
  assert.match(openaiImage, /"model":"gpt-image-2-codex","prompt":/);
  const compat = quickStartCurl({ id: "glm-5.4", protocol: "compat" });
  assert.match(compat, /^curl https:\/\/api\.tokhive\.ai\/v1\/responses /);
  assert.match(compat, /"model":"glm-5\.4","input":/);
});

test("zhipu compat models are parsed and labeled", () => {
  const body = structuredClone(fixture);
  body.models.push({
    id: "glm-5.4",
    name: "GLM-5.4",
    platform: "zhipu",
    protocol: "compat",
    kind: "text",
    cache_mode: "read",
    context_window: 200000,
    knowledge_cutoff: null,
    capabilities: ["coding"],
    official_input_price: "0.6",
    minimum_input_price: "0.3",
    official_prices: { input: "0.6", output: "2.2", cache_read: "0.1" },
    minimum_prices: { input: "0.3", output: "1.1", cache_read: "0.05" },
  });
  const parsed = parseModelPrices(body).models.find((m) => m.id === "glm-5.4");
  assert.ok(parsed);
  assert.equal(parsed.protocol, "compat");
  assert.equal(modelPlatformLabel(parsed.platform), "Zhipu");
});
