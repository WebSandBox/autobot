import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { JsonTaskStore } from "../server/store.mjs";
import { AgentRuntime, parseTaskMarkdown, classifyCommand } from "../server/runtime.mjs";

const markdown = `---
title: "Safe task"
agent: coder
mode: plan
---

# Objective

- [ ] Inspect repository
- [ ] Run tests
`;

test("parses Markdown frontmatter and checklist", () => {
  const task = parseTaskMarkdown(markdown);
  assert.equal(task.title, "Safe task");
  assert.equal(task.agent, "coder");
  assert.deepEqual(task.steps, ["Inspect repository", "Run tests"]);
});

test("rejects unsupported YAML and unknown agent", () => {
  assert.throws(() => parseTaskMarkdown("# no frontmatter"), /frontmatter/);
  assert.throws(() => parseTaskMarkdown(markdown.replace("agent: coder", "agent: root")), /Unknown agent/);
});

test("command catalog is closed and rejects arbitrary shell", () => {
  assert.equal(classifyCommand("node-version").allowed, true);
  assert.equal(classifyCommand("npm test").allowed, false);
  assert.equal(classifyCommand("rm -rf /").allowed, false);
});

test("plan-only task never calls the runner", async () => {
  let calls = 0;
  const runtime = new AgentRuntime({ runner: async () => { calls++; return { stdout: "ok", durationMs: 1 }; } });
  const task = runtime.createTask(markdown);
  const result = await runtime.run(task.id, "node-version");
  assert.equal(result.skipped, true);
  assert.equal(calls, 0);
});

test("manual mode creates an approval request before execution", async () => {
  let calls = 0;
  const runtime = new AgentRuntime({ runner: async () => { calls++; return { stdout: "ok", durationMs: 1 }; } });
  const task = runtime.createTask(markdown.replace("mode: plan", "mode: manual"));
  const result = await runtime.run(task.id, "node-version");
  assert.equal(result.waitingApproval, true);
  assert.equal(calls, 0);
  const approval = runtime.getTask(task.id).approvals[0];
  runtime.decideApproval(task.id, approval.id, "approved");
  const run = await runtime.run(task.id, "node-version");
  assert.equal(run.status, "completed");
  assert.equal(calls, 1);
});

test("logs include structured agent and command metadata", async () => {
  const runtime = new AgentRuntime({ runner: async () => ({ stdout: "v22", durationMs: 2 }) });
  const task = runtime.createTask(markdown.replace("mode: plan", "mode: autorun"));
  await runtime.run(task.id, "node-version");
  const log = runtime.getLogs(task.id).at(-1);
  assert.equal(log.agent, "command-runner");
  assert.equal(log.commandId, "node-version");
  assert.equal(log.exitCode, 0);
});

test("multi-agent orchestration hands off Planner to Coder to Reviewer and never applies patches", async () => {
  const roles = [];
  const provider = { complete: async ({ role }) => {
    roles.push(role);
    if (role === "planner") return { plan: [{ step: "Inspect source", files: ["src/app.js"], acceptance: ["Tests pass"], risk: "low" }] };
    if (role === "coder") return { summary: "Proposed change", files: [{ path: "src/app.js", unifiedDiff: "--- a/src/app.js\\n+++ b/src/app.js\\n@@ -1 +1 @@\\n-old\\n+new", rationale: "Fix issue" }], tests: ["npm test"] };
    return { verdict: "approve", findings: [], testPlan: ["Run unit tests"] };
  } };
  const runtime = new AgentRuntime({ runner: async () => { throw new Error("Runner must not be called."); } });
  const task = runtime.createTask(markdown);
  const result = await runtime.orchestrate(task.id, provider);
  assert.deepEqual(roles, ["planner", "coder", "reviewer"]);
  assert.equal(result.applied, false);
  assert.equal(result.approval.status, "pending");
  assert.equal(runtime.getArtifacts(task.id).length, 3);
});

test("multi-agent orchestration rejects unsafe proposed paths", async () => {
  const provider = { complete: async ({ role }) => {
    if (role === "planner") return { plan: [{ step: "Do work", files: [], acceptance: [], risk: "low" }] };
    if (role === "coder") return { summary: "unsafe", files: [{ path: "../secrets.txt", unifiedDiff: "diff", rationale: "bad" }], tests: [] };
    return { verdict: "changes_requested", findings: [], testPlan: [] };
  } };
  const runtime = new AgentRuntime();
  const task = runtime.createTask(markdown);
  await assert.rejects(runtime.orchestrate(task.id, provider), /unsafe repository path/);
});

test("persistent store restores tasks and structured logs after runtime restart", () => {
  const directory = mkdtempSync(join(tmpdir(), "agent-runtime-test-"));
  try {
    const store = new JsonTaskStore(directory);
    const first = new AgentRuntime({ store });
    const task = first.createTask(markdown);
    const restored = new AgentRuntime({ store: new JsonTaskStore(directory) });
    assert.equal(restored.getTask(task.id).title, "Safe task");
    assert.equal(restored.getLogs(task.id).length, 2);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("approved patch is applied only after matching approval and receives post-execution review", async () => {
  const patch = "--- a/src/app.js\\n+++ b/src/app.js\\n@@ -1 +1 @@\\n-old\\n+new\\n";
  const workspaceCalls = [];
  const workspace = { applyAndTest: async input => {
    workspaceCalls.push(input);
    return { repository: input.repository, ref: input.ref, paths: ["src/app.js"], applied: true, testExitCode: 0, testOutput: "tests passed", diff: "diff --git a/src/app.js b/src/app.js\\n+new" };
  } };
  const provider = { complete: async ({ role }) => {
    if (role === "planner") return { plan: [{ step: "Update source", files: ["src/app.js"], acceptance: ["Tests pass"], risk: "low" }] };
    if (role === "coder") return { summary: "Update source", files: [{ path: "src/app.js", unifiedDiff: patch, rationale: "Fix" }], tests: ["npm test"] };
    return { verdict: "approve", findings: [], testPlan: ["npm test"] };
  } };
  const runtime = new AgentRuntime({ workspace });
  const taskMarkdown = markdown.replace("mode: plan", "mode: manual").replace("agent: coder", "agent: coder\\nrepository: WebSandBox/autobot\\nref: main");\n  const task = runtime.createTask(taskMarkdown);
  const proposed = await runtime.orchestrate(task.id, provider);
  await assert.rejects(runtime.executeApproved(task.id, proposed.approval.id, provider), /approved patch approval/);
  runtime.decideApproval(task.id, proposed.approval.id, "approved");
  const result = await runtime.executeApproved(task.id, proposed.approval.id, provider);
  assert.equal(result.applied, true);
  assert.equal(result.pushed, false);
  assert.equal(result.deployed, false);
  assert.equal(result.task.status, "reviewed");
  assert.equal(workspaceCalls.length, 1);
  assert.equal(runtime.getArtifacts(task.id).some(item => item.name === "post-execution.diff"), true);
});
