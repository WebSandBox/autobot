import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const token = "integration-test-token";
const origin = "https://preview.example";
const markdown = `---
title: "HTTP integration task"
agent: reviewer
mode: plan
---

## Acceptance
- [ ] Validate authenticated API
- [ ] Persist task state
`;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => server.listen(0, "127.0.0.1", error => error ? reject(error) : resolve()));
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return port;
}

async function startApi(port, dataDir) {
  const child = spawn(process.execPath, ["server/index.mjs"], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      AGENT_API_TOKEN: token,
      AGENT_ALLOWED_ORIGIN: origin,
      AGENT_DATA_DIR: dataDir,
      AGENT_SANDBOX_ENABLED: "false",
      AGENT_LLM_API_KEY: "",
      AGENT_LLM_MODEL: ""
    },
    stdio: ["ignore", "ignore", "pipe"]
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", chunk => { stderr = (stderr + chunk).slice(-4000); });
  const base = "http://127.0.0.1:" + port;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error("Agent API exited during startup: " + stderr);
    try {
      const response = await fetch(base + "/api/health");
      if (response.ok) return { child, base };
    } catch {}
    await sleep(50);
  }
  child.kill("SIGTERM");
  throw new Error("Agent API did not become ready: " + stderr);
}

async function stopApi(child) {
  if (!child || child.exitCode !== null) return;
  child.kill("SIGTERM");
  await Promise.race([
    new Promise(resolve => child.once("exit", resolve)),
    sleep(2000)
  ]);
  if (child.exitCode === null) child.kill("SIGKILL");
}

test("HTTP API enforces auth and CORS, manages tasks and restores persisted state", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "agent-api-integration-"));
  const port = await freePort();
  let server;
  try {
    let started = await startApi(port, dataDir);
    server = started.child;
    let base = started.base;

    const healthResponse = await fetch(base + "/api/health");
    assert.equal(healthResponse.status, 200);
    const health = await healthResponse.json();
    assert.equal(health.ok, true);
    assert.equal(health.authenticated, true);
    assert.equal(health.sandbox, "disabled");
    assert.equal(health.storage, "persistent-json");

    const unauthorized = await fetch(base + "/api/tasks", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ markdown })
    });
    assert.equal(unauthorized.status, 401);

    const forbiddenOrigin = await fetch(base + "/api/health", {
      headers: { origin: "https://untrusted.example" }
    });
    assert.equal(forbiddenOrigin.status, 403);

    const createdResponse = await fetch(base + "/api/tasks", {
      method: "POST",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
        origin
      },
      body: JSON.stringify({ markdown })
    });
    assert.equal(createdResponse.status, 201);
    assert.equal(createdResponse.headers.get("access-control-allow-origin"), origin);
    const created = await createdResponse.json();
    const taskId = created.task.id;
    assert.ok(taskId);

    const planResponse = await fetch(base + "/api/tasks/" + taskId + "/plan", {
      method: "POST",
      headers: { authorization: "Bearer " + token, "content-type": "application/json", origin },
      body: "{}"
    });
    assert.equal(planResponse.status, 200);
    const plan = await planResponse.json();
    assert.equal(plan.plan.length, 2);
    assert.equal(plan.task.status, "planned");

    const runResponse = await fetch(base + "/api/tasks/" + taskId + "/run", {
      method: "POST",
      headers: { authorization: "Bearer " + token, "content-type": "application/json", origin },
      body: JSON.stringify({ commandId: "node-version" })
    });
    assert.equal(runResponse.status, 200);
    const run = await runResponse.json();
    assert.equal(run.result.skipped, true);
    assert.equal(run.result.reason, "plan-only mode");

    const logsResponse = await fetch(base + "/api/tasks/" + taskId + "/logs", {
      headers: { authorization: "Bearer " + token, origin }
    });
    assert.equal(logsResponse.status, 200);
    const logs = await logsResponse.json();
    assert.ok(logs.logs.length >= 4);

    await stopApi(server);
    started = await startApi(port, dataDir);
    server = started.child;
    base = started.base;

    const restoredResponse = await fetch(base + "/api/tasks/" + taskId, {
      headers: { authorization: "Bearer " + token, origin }
    });
    assert.equal(restoredResponse.status, 200);
    const restored = await restoredResponse.json();
    assert.equal(restored.task.title, "HTTP integration task");
    assert.equal(restored.task.status, "planned");
  } finally {
    await stopApi(server);
    rmSync(dataDir, { recursive: true, force: true });
  }
});
