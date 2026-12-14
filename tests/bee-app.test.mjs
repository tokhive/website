import assert from "node:assert/strict";
import { test } from "node:test";
import { downloadsFrom } from "../lib/bee-app.ts";

const base = "https://github.com/tokhive/bee/releases/download/v0.0.22";
const manifest = {
  version: "0.0.22",
  platforms: {
    "darwin-aarch64": { url: `${base}/Bee_0.0.22_aarch64.app.tar.gz` },
    "darwin-x86_64": { url: `${base}/Bee_0.0.22_x64.app.tar.gz` },
  },
};

test("each Mac download is the dmg beside its update archive", () => {
  assert.deepEqual(downloadsFrom(manifest), {
    version: "0.0.22",
    mac: { appleSilicon: `${base}/Bee_0.0.22_aarch64.dmg`, intel: `${base}/Bee_0.0.22_x64.dmg` },
  });
});

test("a manifest missing a Mac build or pointing elsewhere gives no downloads", () => {
  const appleOnly = { "darwin-aarch64": manifest.platforms["darwin-aarch64"] };
  assert.equal(downloadsFrom({ ...manifest, platforms: appleOnly }), null);
  assert.equal(downloadsFrom({ ...manifest, platforms: { ...manifest.platforms, "darwin-x86_64": { url: "https://example.com/Bee.app.tar.gz" } } }), null);
  assert.equal(downloadsFrom({ platforms: manifest.platforms }), null);
});
