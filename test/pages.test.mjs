import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("root Preview entry point contains the Ask AutoBot application shell", () => {
  assert.match(html, /<title>Ask AutoBot<\/title>/);
  assert.match(html, /id="welcome"/);
  assert.match(html, /id="prompt"/);
  assert.match(html, /id="send"/);
  assert.match(html, /id="settings"/);
});

test("root Preview entry point has no external script dependency", () => {
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc=/i);
});

test("all inline JavaScript in the root Preview entry point parses", () => {
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1])
    .filter((source) => source.trim());
  assert.ok(scripts.length > 0, "expected at least one inline script");
  for (const source of scripts) new vm.Script(source);
});
