import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const html=readFileSync(new URL("../login/index.html",import.meta.url),"utf8");
test("AutoBot login offers email/password and GitHub only",()=>{
 assert.match(html,/id="email"[^>]*type="email"/);
 assert.match(html,/id="password"[^>]*type="password"/);
 assert.match(html,/CONTINUE WITH GITHUB/);
 assert.match(html,/const API=\x27\x27;/);
 assert.match(html,/location\.replace\(\x27\/ask\/\x27\)/);
 assert.match(html,/Resend verification/);
 assert.match(html,/Forgot password/);
 assert.match(html,/resendVerify.*addEventListener/s);
 assert.doesNotMatch(html,/gitlab/i);
});
test("AutoBot login page JavaScript parses",()=>{
 const scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(x=>x[1]).filter(x=>x.trim());
 assert.ok(scripts.length);
 for(const source of scripts)new vm.Script(source);
});
