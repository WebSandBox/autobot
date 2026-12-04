import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Preview Wrangler config targets the isolated Preview Worker and D1", async () => {
  const config = await readFile(new URL("../wrangler.preview.toml", import.meta.url), "utf8");
  assert.match(config, /^name = "autobot-cloud-api-preview"$/m);
  assert.match(config, /^main = "worker\/index\.mjs"$/m);
  assert.match(config, /^binding = "DB"$/m);
  assert.match(config, /^database_name = "autobot-cloud-api-preview"$/m);
  assert.match(config, /^database_id = "c987798c-834d-456d-b25b-691f490ed68d"$/m);
  assert.doesNotMatch(config, /^\s*\[ai\]\s*$/m);
});

test("default Wrangler config remains on the separate staging resources", async () => {
  const config = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(config, /^name = "websandbox-autobot-staging"$/m);
  assert.match(config, /^database_name = "websandbox-autobot-staging"$/m);
  assert.match(config, /^database_id = "4368518e-8672-4cbc-ba39-a72abf327509"$/m);
});

test("Workers Builds Preview config uses the isolated Preview D1, not staging D1", async () => {
  const config = await readFile(new URL("../wrangler.toml", import.meta.url), "utf8");
  assert.match(config, /^\[previews\.vars\]$/m);
  assert.match(config, /^\[\[previews\.d1_databases\]\]$/m);
  const previewDatabaseConfig = config.split("[[previews.d1_databases]]")[1] || "";
  assert.match(previewDatabaseConfig, /^database_id = "c987798c-834d-456d-b25b-691f490ed68d"$/m);
  assert.doesNotMatch(previewDatabaseConfig, /4368518e-8672-4cbc-ba39-a72abf327509/);
});
