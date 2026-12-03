import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../site/autobot/index.html", import.meta.url), "utf8");

test("authenticated AutoBot workspace exposes repository and approval controls", () => {
  assert.match(html, /api\/v1\/auth\/session/);
  assert.match(html, /id="connections"/);
  assert.match(html, /id="repositories"/);
  assert.match(html, /id="approval-form"/);
  assert.match(html, /id="approvals"/);
  assert.match(html, /id="connect-github"/);
  assert.match(html, /id="connect-gitlab"/);
  assert.match(html, /Merge and arbitrary shell execution are disabled/);
});

test("workspace UI parses all inline JavaScript and has no remote script dependency", () => {
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc=/i);
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1])
    .filter((source) => source.trim());
  assert.ok(scripts.length > 0);
  for (const source of scripts) new vm.Script(source);
});
