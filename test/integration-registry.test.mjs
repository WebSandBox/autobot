import test from "node:test";
import assert from "node:assert/strict";
import {
  INTEGRATION_CATALOG_VERSION,
  INTEGRATIONS,
  findIntegration,
  listIntegrations,
} from "../worker/lib/integration-registry.mjs";

test("integration catalog exposes all requested source projects", () => {
  assert.equal(INTEGRATION_CATALOG_VERSION, 1);
  const ids = INTEGRATIONS.map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of [
    "vercel-blob-ai-sdk",
    "workflow-magic-link-example",
    "ai-sdk-starter-xai",
    "ai-sdk-reasoning-starter",
    "ai-sdk-tool-as-package-template",
    "ai-sdk-starter-braintrust",
    "x402-ai-starter",
    "ai-sdk-starter-groq",
    "ai-sdk-starter-deepinfra",
    "ai-cli",
    "workflow-builder-template",
    "vercel-multi-project-platform",
    "personal-agent-template",
    "paseo-vercel-sandbox",
    "coding-agent-template",
    "fx0",
  ]) {
    assert.ok(findIntegration(id), `missing integration: ${id}`);
  }
});

test("catalog entries contain safe source URLs and credential names only", () => {
  for (const item of INTEGRATIONS) {
    assert.match(item.source, /^https:\/\//);
    assert.ok(Array.isArray(item.capabilities));
    assert.ok(Array.isArray(item.credentialNames));
    assert.ok(item.credentialNames.every((name) => /^[A-Z][A-Z0-9_]*$/.test(name)));
    assert.equal(Object.hasOwn(item, "secret"), false);
    assert.equal(Object.hasOwn(item, "token"), false);
  }
});

test("Vercel multi-project adapter is Preview-only and cannot change production", () => {
  const item = findIntegration("vercel-multi-project-platform");
  assert.equal(item.status, "preview-only-disabled");
  assert.deepEqual(item.safety.allowedTargets, ["preview"]);
  assert.equal(item.safety.productionEnabled, false);
  assert.equal(item.safety.publicDeploymentProtectionBypass, false);
  assert.equal(item.safety.customDomainChangesAllowed, false);
});

test("listIntegrations returns detached arrays", () => {
  const listed = listIntegrations();
  listed[0].capabilities.push("mutated");
  assert.equal(INTEGRATIONS[0].capabilities.includes("mutated"), false);
});
