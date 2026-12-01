import { spawnSync } from "node:child_process";

const api = process.env.AUTOBOT_STAGING_API_URL;
const token = process.env.AUTOBOT_RUNNER_TOKEN;
if (!api || !token) throw new Error("Missing AUTOBOT_STAGING_API_URL or AUTOBOT_RUNNER_TOKEN");

async function call(path, body) {
  const response = await fetch(new URL(path, api), {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", "x-runner-id": process.env.GITHUB_RUN_ID || "github-actions" },
    body: JSON.stringify(body || {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`AutoBot API ${response.status}: ${JSON.stringify(data)}`);
  return data;
}

const claim = await call("/internal/runner/claim", {});
if (!claim.job) {
  console.log("No queued staging task.");
  process.exit(0);
}

console.log(`Claimed validation task ${claim.job.id}: ${claim.job.title}`);
const commands = [
  ["npm", ["ci"]],
  ["npm", ["run", "check"]],
  ["npm", ["test"]]
];
let output = "";
let failure = "";
for (const [command, args] of commands) {
  const result = spawnSync(command, args, { encoding: "utf8", timeout: 8 * 60 * 1000, maxBuffer: 8 * 1024 * 1024 });
  output += `$ ${command} ${args.join(" ")}\n${result.stdout || ""}\n${result.stderr || ""}\n`;
  if (result.error || result.status !== 0) {
    failure = result.error?.message || `Command exited ${result.status}`;
    break;
  }
}
await call("/internal/runner/complete", {
  id: claim.job.id,
  status: failure ? "failed" : "succeeded",
  output,
  error: failure
});
if (failure) {
  console.error(failure);
  process.exitCode = 1;
} else {
  console.log("Fixed repository validation passed.");
}