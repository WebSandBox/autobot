import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.mjs";
import { compileCallscriptPlan } from "../worker/lib/callscript-plan.mjs";
import { diagnosticFor } from "../worker/lib/diagnostics.mjs";

const validSource = JSON.stringify({
  version: 1,
  steps: [
    { id: "inspect", tool: "repository.inspect", input: { repository_id: "repo-1" } },
    { id: "readme", tool: "repository.read_file", input: { repository_id: "repo-1", ref: "main", path: "README.md" }, depends_on: ["inspect"] }
  ],
  intent: { repository_id: "repo-1", action: "write_files", summary: "Propose a documentation change", target_branch: "feat/docs-update", files: [{ path: "docs/overview.md", content: "# Overview\n" }] }
});

test("Callscript plan compiler returns a bounded inert plan", () => {
  const result = compileCallscriptPlan(validSource);
  assert.equal(result.ok, true, JSON.stringify(result.error));
  assert.equal(result.plan.execution.mode, "disabled");
  assert.equal(result.plan.execution.executable, false);
  assert.equal(result.plan.execution.tools_invoked, 0);
  assert.equal(result.plan.steps.length, 2);
  assert.deepEqual(result.plan.steps[1].depends_on, ["inspect"]);
  assert.equal(result.plan.approval_gate.required, true);
  assert.equal(result.plan.approval_gate.status, "not_requested");
});

test("Callscript plan compiler rejects JavaScript instead of parsing or evaluating it", () => {
  const result = compileCallscriptPlan("await fetch('https://example.com');");
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "AUTOBOT_CODE_1001");
});

test("Callscript plan compiler rejects tools outside the read-only allowlist", () => {
  const result = compileCallscriptPlan(JSON.stringify({
    version: 1,
    steps: [{ id: "run", tool: "shell.exec", input: { command: "whoami" } }]
  }));
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "AUTOBOT_CODE_1003");
});

test("Callscript plan compiler rejects dependency cycles", () => {
  const result = compileCallscriptPlan(JSON.stringify({
    version: 1,
    steps: [
      { id: "first", tool: "repository.inspect", input: { repository_id: "repo" }, depends_on: ["second"] },
      { id: "second", tool: "repository.inspect", input: { repository_id: "repo" }, depends_on: ["first"] }
    ]
  }));
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "AUTOBOT_CODE_1005");
});

test("Callscript plan compiler rejects path traversal", () => {
  const result = compileCallscriptPlan(JSON.stringify({
    version: 1,
    steps: [{ id: "read", tool: "repository.read_file", input: { repository_id: "repo", ref: "main", path: "../secrets.env" } }]
  }));
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "AUTOBOT_CODE_1002");
});

test("Callscript plan compiler rejects prototype keys", () => {
  const result = compileCallscriptPlan('{"version":1,"steps":[{"id":"inspect","tool":"repository.inspect","input":{"repository_id":"repo","__proto__":{"polluted":true}}}]}');
  assert.equal(result.ok, false);
  assert.match(result.error.message, /Prototype-related keys/);
});

test("Callscript plan compiler enforces source and step limits", () => {
  assert.equal(compileCallscriptPlan("x".repeat(16_385)).error.code, "AUTOBOT_CODE_1004");
  const steps = Array.from({ length: 13 }, (_, i) => ({ id: "step-" + i, tool: "repository.inspect", input: { repository_id: "repo" } }));
  assert.equal(compileCallscriptPlan(JSON.stringify({ version: 1, steps })).ok, false);
});

test("authenticated Code Mode endpoint returns plan-only JSON without invoking tools", async () => {
  const env = { AUTOBOT_API_TOKEN: "test-token", AUTOBOT_WORKSPACE_ID: "test-workspace" };
  const response = await worker.fetch(new Request("https://worker.test/api/v1/code/plan", {
    method: "POST",
    headers: { authorization: "Bearer test-token", "content-type": "application/json" },
    body: JSON.stringify({ source: validSource })
  }), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.status, "plan_only");
  assert.match(body.plan_sha256, /^[a-f0-9]{64}$/);
  assert.equal(body.plan.execution.executable, false);
  assert.equal(body.plan.execution.tools_invoked, 0);
  assert.equal(body.plan.approval_gate.status, "not_requested");
});

test("Code Mode endpoint requires authentication and emits stable diagnostics", async () => {
  const env = { AUTOBOT_API_TOKEN: "test-token", AUTOBOT_WORKSPACE_ID: "test-workspace" };
  const response = await worker.fetch(new Request("https://worker.test/api/v1/code/plan", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ source: validSource })
  }), env);
  assert.equal(response.status, 401);
  const body = await response.json();
  assert.equal(body.diagnostic.code, "AUTOBOT_AUTH_1001");
});

test("Code Mode endpoint rejects executable JavaScript with a stable diagnostic", async () => {
  const env = { AUTOBOT_API_TOKEN: "test-token" };
  const response = await worker.fetch(new Request("https://worker.test/api/v1/code/plan", {
    method: "POST",
    headers: { authorization: "Bearer test-token", "content-type": "application/json" },
    body: JSON.stringify({ source: "globalThis.process.exit(1)" })
  }), env);
  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.diagnostic.code, "AUTOBOT_CODE_1001");
  assert.equal(body.diagnostic.retryable, false);
});

test("generic API errors preserve legacy error strings and add stable diagnostics", async () => {
  const env = { AUTOBOT_API_TOKEN: "test-token" };
  const response = await worker.fetch(new Request("https://worker.test/api/v1/connections"), env);
  assert.equal(response.status, 401);
  const body = await response.json();
  assert.equal(body.error, "Unauthorized");
  assert.equal(body.diagnostic.code, "AUTOBOT_AUTH_1001");
});


test("Callscript plan compiler rejects undeclared tool input properties", () => {
  const result = compileCallscriptPlan(JSON.stringify({
    version: 1,
    steps: [{ id: "inspect", tool: "repository.inspect", input: { repository_id: "repo", command: "cat /etc/passwd" } }]
  }));
  assert.equal(result.ok, false);
  assert.match(result.error.message, /Unknown tool input property/);
});

test("Callscript plan compiler rejects unsafe Git refs", () => {
  const result = compileCallscriptPlan(JSON.stringify({
    version: 1,
    steps: [{ id: "tree", tool: "repository.list_tree", input: { repository_id: "repo", ref: "main..secret" } }]
  }));
  assert.equal(result.ok, false);
});

test("Callscript plan compiler rejects duplicate proposed file paths", () => {
  const result = compileCallscriptPlan(JSON.stringify({
    version: 1,
    steps: [{ id: "inspect", tool: "repository.inspect", input: { repository_id: "repo" } }],
    intent: {
      repository_id: "repo", action: "write_files", summary: "Duplicate path test", target_branch: "feat/test",
      files: [{ path: "README.md", content: "one" }, { path: "README.md", content: "two" }]
    }
  }));
  assert.equal(result.ok, false);
  assert.match(result.error.message, /paths must be unique/);
});

test("diagnostic classifier maps common API failure classes", () => {
  assert.equal(diagnosticFor("CSRF validation failed", 403).code, "AUTOBOT_AUTH_1002");
  assert.equal(diagnosticFor("Approval expired", 409).code, "AUTOBOT_STATE_1001");
  assert.equal(diagnosticFor("Provider API HTTP 502", 502).code, "AUTOBOT_PROVIDER_1001");
});
