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

test("root Preview uses the dark square visual system and a consistent AutoBot mark", () => {
  assert.match(html, /color-scheme:dark/);
  assert.match(html, /--bg:#050505/);
  assert.match(html, /border-radius:0/);
  assert.match(html, /aria-label="AutoBot logo"/);
  assert.doesNotMatch(html, /[✳◫▦]/);
});

test("root Preview exposes a local file reader for supported text and source files", () => {
  assert.match(html, /id="upload"/);
  assert.match(html, /id="fileInput"/);
  assert.match(html, /accept="[^"]*\.md/);
  assert.match(html, /MAX_FILE_BYTES=512\*1024/);
  assert.match(html, /await file\.text\(\)/);
  assert.match(html, /BEGIN FILE/);
  assert.match(html, /MAX_CONTEXT_CHARS=7000/);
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
