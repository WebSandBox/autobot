import { readFileSync, statSync } from "node:fs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const functionSource = readFileSync(new URL("../functions/api/health.js", import.meta.url), "utf8");
const config = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");

for (const id of ["api-url", "api-token", "connect-api", "orchestrate", "approval-panel", "approval-list", "diff-preview", "logs", "md", "plan", "run"]) {
  if (!html.includes('id="' + id + '"')) throw new Error("Required dashboard control is missing: " + id);
}
if (!html.includes("PREVIEW") || !html.includes("STATIC PREVIEW")) throw new Error("Dashboard must clearly identify itself as a static Preview.");
if (!html.includes('id="api-token" aria-label="Agent API token" type="password"')) throw new Error("API token input must be masked.");
if (!html.includes('id="api-url" aria-label="Agent API URL" value="https://websandbox-autobot-staging.websandbox-autobot-staging.workers.dev"')) throw new Error("Dashboard must default to the dedicated staging Worker URL.");
if (!html.includes("/api/v1/tasks")) throw new Error("Dashboard must call the versioned staging task API.");
if (!functionSource.includes('mode: "static-preview"') || !functionSource.includes("persistentTasks: false") || !functionSource.includes("productionAccess: false")) throw new Error("Pages health Function must describe the static Preview boundary.");
if (!config.includes('"pages_build_output_dir": "./public"')) throw new Error("Wrangler Pages output directory must be ./public.");
if (statSync(new URL("../public/index.html", import.meta.url)).size < 10000) throw new Error("Dashboard asset is unexpectedly small.");
process.stdout.write("Pages dashboard controls and staging API boundary passed.\\n");
