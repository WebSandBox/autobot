import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const blocks = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
if (!blocks.length) throw new Error("No inline JavaScript blocks found.");
for (const [index, match] of blocks.entries()) {
  try {
    new Function(match[1]);
  } catch (error) {
    throw new Error("Inline script " + (index + 1) + " failed syntax validation: " + error.message);
  }
}
for (const id of ["api-url", "api-token", "connect-api", "orchestrate", "approval-panel", "approval-list", "diff-preview", "logs"]) {
  if (!html.includes('id="' + id + '"')) throw new Error("Required dashboard control is missing: " + id);
}
process.stdout.write("Validated " + blocks.length + " inline script block(s) and required Agent Runtime controls.\n");
