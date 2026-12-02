import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const html=readFileSync(new URL("../ask/index.html",import.meta.url),"utf8");
test("Ask AutoBot uses the authenticated first-party browser session",()=>{
 assert.match(html,/fetch\("\/api\/v1\/auth\/session",\{credentials:"include"/);
 assert.match(html,/location\.replace\("\/login\/"\)/);
 assert.match(html,/fetch\("\/api\/v1\/ai\/plan",\{method:"POST",credentials:"include"/);
 assert.doesNotMatch(html,/apiToken|state\.token|authorization:\s*"Bearer/);
});
test("Ask AutoBot JavaScript parses",()=>{
 const scripts=[...html.matchAll(/<script\\b[^>]*>([\\s\\S]*?)<\\/script>/gi)].map(x=>x[1]).filter(x=>x.trim());
 assert.ok(scripts.length);
 for(const source of scripts)new vm.Script(source);
});
