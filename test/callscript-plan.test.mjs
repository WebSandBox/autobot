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

const inspectStep = { id: "inspect", tool: "repository.inspect", input: { repository_id: "repo-1" } };
const sourceFor = (overrides = {}) => JSON.stringify({ version: 1, steps: [inspectStep], ...overrides });

function assertPlanError(source, code, path, label) {
  const result = compileCallscriptPlan(source);
  assert.equal(result.ok, false, label);
  assert.deepEqual({ code: result.error.code, path: result.error.path }, { code, path }, label);
}

test("accepts forward dependencies and shared prerequisites without reordering steps", () => {
  const steps = [
    { id: "summary", tool: "plan.summarize", input: { text: "Summarize the repository" }, depends_on: ["tree", "read"] },
    { id: "tree", tool: "repository.list_tree", input: { repository_id: "repo-1", ref: "refs/heads/main" }, depends_on: ["inspect"] },
    { id: "read", tool: "repository.read_file", input: { repository_id: "repo-1", ref: "main", path: "docs/overview.md" }, depends_on: ["inspect"] },
    inspectStep
  ];
  const output = { sections: ["Overview", null], compact: true };
  const result = compileCallscriptPlan(sourceFor({ steps, output }));
  assert.equal(result.ok, true, JSON.stringify(result.error));
  assert.deepEqual(result.plan.steps, [...steps.slice(0, -1), { ...inspectStep, depends_on: [] }]);
  assert.deepEqual(result.plan.output, output);
  assert.equal(Object.hasOwn(result.plan, "intent"), false);
  assert.equal(result.plan.approval_gate.required, false);
  assert.equal(result.plan.approval_gate.status, "not_applicable");
});

test("reports schema violations at the offending plan field", () => {
  const cases = [
    ["non-object root", "[]", "$"],
    ["wrong version", sourceFor({ version: "1" }), "$.version"],
    ["unknown root field", sourceFor({ extra: true }), "$.extra"],
    ["empty steps", sourceFor({ steps: [] }), "$.steps"],
    ["non-object step", sourceFor({ steps: [null] }), "$.steps[0]"],
    ["unknown step field", sourceFor({ steps: [{ ...inspectStep, extra: true }] }), "$.steps[0].extra"],
    ["invalid id", sourceFor({ steps: [{ ...inspectStep, id: "Inspect" }] }), "$.steps[0].id"],
    ["non-object input", sourceFor({ steps: [{ ...inspectStep, input: [] }] }), "$.steps[0].input"],
    ["empty repository id", sourceFor({ steps: [{ ...inspectStep, input: { repository_id: "" } }] }), "$.steps[0].input.repository_id"],
    ["read_file requires path", sourceFor({ steps: [{ ...inspectStep, tool: "repository.read_file", input: { repository_id: "repo-1", ref: "main" } }] }), "$.steps[0].input"],
    ["blank summary", sourceFor({ steps: [{ ...inspectStep, tool: "plan.summarize", input: { text: " " } }] }), "$.steps[0].input.text"]
  ];
  for (const [label, source, path] of cases) {
    assertPlanError(source, "AUTOBOT_CODE_1002", path, label);
  }
});

test("validates dependency shape and references before cycle detection", () => {
  for (const depends_on of ["inspect", [1], ["missing"], ["inspect"]]) {
    assertPlanError(sourceFor({ steps: [{ ...inspectStep, depends_on }] }),
      "AUTOBOT_CODE_1002", "$.steps[0].depends_on", JSON.stringify(depends_on));
  }
  assertPlanError(sourceFor({ steps: [inspectStep, inspectStep] }),
    "AUTOBOT_CODE_1002", "$.steps[1].id", "duplicate id");
});

test("accepts the inclusive source and step limits", () => {
  const steps = Array.from({ length: 12 }, (_, index) => ({
    ...inspectStep, id: "step-" + index
  }));
  const source = sourceFor({ steps }).padEnd(16_384);
  const result = compileCallscriptPlan(source);
  assert.equal(result.ok, true, JSON.stringify(result.error));
  assert.equal(result.plan.steps.length, 12);
  assert.deepEqual(result.limits, { maxSourceChars: 16_384, maxSteps: 12, maxPlanBytes: 32_768 });
  assertPlanError(source + " ", "AUTOBOT_CODE_1004", "$", "one character over");
});

test("bounds nested output metadata and identifies the failing value", () => {
  const nested = depth => Array.from({ length: depth }).reduce(value => [value], null);
  const maxOutput = { list: Array(64).fill(null), text: "x".repeat(4096) };
  assert.deepEqual(compileCallscriptPlan(sourceFor({ output: maxOutput })).plan?.output, maxOutput);
  assert.equal(compileCallscriptPlan(sourceFor({ output: nested(8) })).ok, true);
  for (const [output, path] of [
    [nested(9), "$.output" + "[0]".repeat(9)],
    [{ list: Array(65).fill(null) }, "$.output.list"],
    [{ text: "x".repeat(4097) }, "$.output.text"],
    [Object.fromEntries(Array.from({ length: 33 }, (_, i) => ["key" + i, null])), "$.output"],
    [[{ constructor: "ordinary JSON data" }], "$.output[0].constructor"]
  ]) {
    assertPlanError(sourceFor({ output }), "AUTOBOT_CODE_1002", path, path);
  }
});

const branchIntent = {
  repository_id: "repo-1", action: "create_branch",
  summary: "Propose a docs branch", target_branch: "feat/docs"
};

test("accepts each proposed intent without authorizing execution", () => {
  for (const intent of [
    branchIntent,
    { ...branchIntent, action: "write_files", files: [{ path: "docs/draft.md", content: "" }] },
    { ...branchIntent, action: "open_pull_request", title: "Update docs" },
    { ...branchIntent, action: "open_merge_request", title: "Update docs" }
  ]) {
    const result = compileCallscriptPlan(sourceFor({ intent }));
    assert.equal(result.ok, true, intent.action);
    assert.deepEqual(result.plan.intent, intent);
    assert.deepEqual(result.plan.execution, { mode: "disabled", executable: false, tools_invoked: 0 });
    assert.equal(result.plan.approval_gate.required, true);
    assert.equal(result.plan.approval_gate.status, "not_requested");
  }
});

test("rejects invalid intent fields according to the selected action", () => {
  const files = [{ path: "docs/draft.md", content: "draft" }];
  for (const [overrides, field] of [
    [{ summary: "x".repeat(1001) }, "summary"],
    [{ target_branch: "" }, "target_branch"],
    [{ files }, "files"],
    [{ title: "Update docs" }, "title"],
    [{ action: "open_pull_request" }, "title"],
    [{ action: "open_merge_request", title: "x".repeat(201) }, "title"],
    [{ action: "write_files", files: [] }, "files"],
    [{ action: "write_files", files: Array.from({ length: 21 }, (_, i) => ({ ...files[0], path: "docs/" + i })) }, "files"],
    [{ action: "write_files", files: [{ ...files[0], content: 1 }] }, "files[0]"]
  ]) {
    assertPlanError(sourceFor({ intent: { ...branchIntent, ...overrides } }),
      "AUTOBOT_CODE_1002", "$.intent." + field, JSON.stringify(Object.keys(overrides)));
  }
  assertPlanError(sourceFor({ intent: { ...branchIntent, action: "delete_branch" } }),
    "AUTOBOT_CODE_1003", "$.intent.action", "unsupported action");
});

function postPlan(body, headers = { authorization: "Bearer test-token" }, env = {}) {
  return worker.fetch(new Request("https://worker.test/api/v1/code/plan", {
    method: "POST", headers: { "content-type": "application/json", ...headers }, body
  }), { AUTOBOT_API_TOKEN: "test-token", ...env });
}

test("Code Mode distinguishes malformed request JSON from invalid plan fields", async () => {
  const malformed = await postPlan("{");
  assert.equal(malformed.status, 400);
  assert.deepEqual(await malformed.json(), {
    error: "Valid JSON body required",
    diagnostic: { code: "AUTOBOT_INPUT_1001", title: "Invalid JSON", status: 400, retryable: false }
  });

  const invalid = await postPlan(JSON.stringify({ source: sourceFor({ version: 2 }) }));
  assert.equal(invalid.status, 400);
  assert.deepEqual(await invalid.json(), {
    error: "Only plan version 1 is supported",
    diagnostic: {
      code: "AUTOBOT_CODE_1002", title: "Code Mode plan rejected",
      status: 400, retryable: false, path: "$.version"
    }
  });
});

test("Code Mode checks browser CSRF before parsing, then accepts a verified session", async () => {
  const lookups = [];
  const DB = {
    prepare(sql) {
      lookups.push(sql);
      return { bind: () => ({ first: async () => ({
        user_id: "user-1", csrf_token: "csrf-valid", expires_at: "2099-01-01T00:00:00.000Z"
      }) }) };
    }
  };
  const cookie = "autobot_session=browser-token";
  for (const headers of [{ cookie }, { cookie, "x-csrf-token": "wrong" }]) {
    const response = await postPlan("{", headers, { DB });
    assert.equal(response.status, 403);
    assert.deepEqual(await response.json(), {
      error: "CSRF validation failed",
      diagnostic: { code: "AUTOBOT_AUTH_1002", title: "Request verification failed", status: 403, retryable: false }
    });
  }

  const response = await postPlan(JSON.stringify({ source: validSource }),
    { cookie, "x-csrf-token": "csrf-valid" }, { DB });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).plan.approval_gate.status, "not_requested");
  assert.equal(lookups.length, 3);
  for (const sql of lookups) assert.match(sql, /^SELECT .+ FROM auth_user_sessions\b/);
});

test("Code Mode hashes canonical plan content without consulting providers or D1", async t => {
  const provider = t.mock.method(globalThis, "fetch", async () => {
    throw new Error("Unexpected provider request");
  });
  const prepare = t.mock.fn(() => {
    throw new Error("Unexpected D1 query");
  });
  async function submit(source) {
    const response = await postPlan(JSON.stringify({ source }), undefined, { DB: { prepare } });
    assert.equal(response.status, 200);
    return response.json();
  }

  const first = await submit(sourceFor({ intent: branchIntent, output: { meta: { a: 1, b: 2 } } }));
  const reordered = await submit(JSON.stringify({
    output: { meta: { b: 2, a: 1 } }, intent: branchIntent,
    steps: [{ input: inspectStep.input, tool: inspectStep.tool, id: inspectStep.id, depends_on: [] }], version: 1
  }, null, 2));
  const changed = await submit(sourceFor({ intent: branchIntent, output: { meta: { a: 1, b: 3 } } }));
  assert.deepEqual(first.plan, reordered.plan);
  assert.match(first.plan_sha256, /^[a-f0-9]{64}$/);
  assert.equal(first.plan_sha256, reordered.plan_sha256);
  assert.notEqual(first.plan_sha256, changed.plan_sha256);
  assert.equal(provider.mock.callCount(), 0);
  assert.equal(prepare.mock.callCount(), 0);
});

test("unexpected session errors are replaced by a generic internal diagnostic", async () => {
  const response = await postPlan(JSON.stringify({ source: validSource }), {
    cookie: "autobot_session=browser-token"
  }, {
    DB: { prepare() { throw new Error("private database detail"); } }
  });
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), {
    error: "Internal service error",
    diagnostic: { code: "AUTOBOT_SERVICE_1002", title: "Internal service error", status: 500, retryable: true }
  });
});
