import test from "node:test";
import assert from "node:assert/strict";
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
