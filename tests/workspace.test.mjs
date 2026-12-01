import test from "node:test";
import assert from "node:assert/strict";
import { IsolatedRepositoryWorkspace, safePatchPaths } from "../server/workspace.mjs";
import { mkdirSync } from "node:fs";

const patch = "--- a/src/app.js\n+++ b/src/app.js\n@@ -1 +1 @@\n-old\n+new\n";

test("workspace accepts only configured repositories and safe refs", async () => {
  const workspace = new IsolatedRepositoryWorkspace({ allowedRepositories: ["WebSandBox/autobot"], enabled: true, clone: async () => {}, execute: async () => ({ stdout: "" }) });
  await assert.rejects(workspace.applyAndTest({ repository: "someone/else", ref: "main", patch }), /not in AGENT_ALLOWED_REPOSITORIES/);
  await assert.rejects(workspace.applyAndTest({ repository: "WebSandBox/autobot", ref: "../main", patch }), /ref is invalid/);
});

test("patch path parser rejects traversal and secret paths", () => {
  assert.deepEqual(safePatchPaths(patch), ["src/app.js"]);
  assert.throws(() => safePatchPaths("--- a/../../etc/passwd\n+++ b/../../etc/passwd\n@@\n"), /unsafe path/);
  assert.throws(() => safePatchPaths("--- a/.env\n+++ b/.env\n@@\n"), /unsafe path/);
});

test("workspace applies patch, runs fixed tests, and collects post-execution diff in offline Docker", async () => {
  const calls = [];
  const workspace = new IsolatedRepositoryWorkspace({
    allowedRepositories: ["WebSandBox/autobot"],
    enabled: true,
    clone: async (url, ref, destination) => { mkdirSync(destination, { recursive: true }); calls.push({ clone: [url, ref, destination] }); },
    execute: async args => {
      calls.push({ docker: args });
      if (args.some(value => typeof value === "string" && value.includes("npm test"))) return { stdout: "12 tests passed", stderr: "" };
      if (args.some(value => typeof value === "string" && value.includes("--binary"))) return { stdout: "diff --git a/src/app.js b/src/app.js\n+new", stderr: "" };
      return { stdout: "patch applied", stderr: "" };
    }
  });
  const result = await workspace.applyAndTest({ repository: "WebSandBox/autobot", ref: "main", patch, taskId: "unit-test" });
  assert.equal(result.applied, true);
  assert.equal(result.testExitCode, 0);
  assert.match(result.diff, /diff --git/);
  const dockerCalls = calls.filter(x => x.docker);
  assert.equal(dockerCalls.length, 3);
  assert.ok(dockerCalls.every(x => x.docker.includes("--network=none")));
  assert.ok(dockerCalls.every(x => x.docker.includes("--read-only")));
});

// Regression coverage for the approval-bound isolated workspace.
