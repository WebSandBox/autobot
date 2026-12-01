import { readFileSync } from "node:fs";

function validateScripts(path) {
  const html = readFileSync(new URL(path, import.meta.url), "utf8");
  const blocks = [...html.matchAll(/<script\\b[^>]*>([\\s\\S]*?)<\\/script>/gi)];
  if (!blocks.length) throw new Error(path + ": no inline JavaScript blocks found.");
  for (const [index, match] of blocks.entries()) {
    try { new Function(match[1]); }
    catch (error) { throw new Error(path + " inline script " + (index + 1) + " failed: " + error.message); }
  }
  return blocks.length;
}

const root = readFileSync(new URL("../index.html", import.meta.url), "utf8");
for (const id of ["api-url", "api-token", "connect-api", "orchestrate", "approval-panel", "approval-list", "diff-preview", "logs"]) {
  if (!root.includes('id="' + id + '"')) throw new Error("Root dashboard control is missing: " + id);
}
if (!root.includes('id="api-url" aria-label="Agent API URL" value=""')) throw new Error("Root preview must not default to localhost.");
if (!root.includes("PREVIEW / RUNTIME DISCONNECTED")) throw new Error("Root dashboard must identify its disconnected Preview state.");

const total = validateScripts("../index.html") + validateScripts("../public/index.html");
const publicHtml = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
if (!publicHtml.includes("https://websandbox-autobot-staging.websandbox-autobot-staging.workers.dev")) throw new Error("Pages dashboard must point to the dedicated staging Worker.");
if (!publicHtml.includes("/api/v1/tasks")) throw new Error("Pages dashboard must use the versioned staging API.");
process.stdout.write("Validated " + total + " inline scripts and root/Pages dashboard controls.\\n");
