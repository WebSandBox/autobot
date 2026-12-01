import { readFileSync, statSync } from "node:fs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const functionSource = readFileSync(new URL("../functions/api/health.js", import.meta.url), "utf8");
const config = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
if (!html.includes("OPEN GITHUB ACTIONS") || !html.includes("PREVIEW")) throw new Error("Pages dashboard is missing required preview controls.");
if (!functionSource.includes('runner: "GitHub-hosted Actions"') || !functionSource.includes("persistentTasks: false")) throw new Error("Pages health Function does not describe the safe preview boundary.");
if (!config.includes('"pages_build_output_dir": "./public"')) throw new Error("Wrangler Pages output directory must be ./public.");
if (statSync(new URL("../public/index.html", import.meta.url)).size < 1000) throw new Error("Pages dashboard asset is unexpectedly small.");
process.stdout.write("Pages preview checks passed.\n");
