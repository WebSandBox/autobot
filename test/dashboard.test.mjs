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
  assert.match(html, /import\(["']\.\/vendor\/ui-sdk\/web\.js["']\)/);
  assert.match(html, /href=["']\.\/vendor\/ui-sdk\/web\.css["']/);
  const sdkLoader = readFileSync(new URL("../site/autobot/vendor/ui-sdk/web.js", import.meta.url), "utf8");
  const sdkTabs = readFileSync(new URL("../site/autobot/vendor/ui-sdk/web/tabs.js", import.meta.url), "utf8");
  assert.ok(sdkLoader.length > 500, "expected locally vendored UI SDK loader");
  assert.ok(sdkTabs.length > 100, "expected locally vendored Tabs component");
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
    .map((match) => match[1])
    .filter((source) => source.trim());
  assert.ok(scripts.length > 0);
  for (const source of scripts) new vm.Script(source);
});


test("AutoBot workspace follows UI Design Spec v1.0 and exposes authenticated v0 chat UI",()=>{
  assert.match(html,/--surface-1:#0a0a0a/);
  assert.match(html,/--border:#262626/);
  assert.match(html,/border-radius:0!important/);
  assert.match(html,/max-width:480px/);
  assert.match(html,/id="chat-view"/);
  assert.match(html,/id="v0-chat-form"/);
  assert.match(html,/api\('\/api\/v1\/v0\/chats'/);
  assert.match(html,/id="floating-toolbar"/);
  assert.match(html,/PREVIEW GENERATION/);
});
