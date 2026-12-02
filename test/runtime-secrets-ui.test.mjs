import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html=readFileSync(new URL("../settings/variables-secrets/index.html",import.meta.url),"utf8");
test("Variables & Secrets page exposes the allowlisted runtime configuration form",()=>{
 for(const key of ["GITHUB_AUTH_CLIENT_ID","GITHUB_AUTH_CLIENT_SECRET","TOKEN_ENCRYPTION_KEY","RESEND_API_KEY","AUTH_EMAIL_FROM","DASHBOARD_ORIGIN","WORKER_ORIGIN"])assert.match(html,new RegExp(key));
 assert.match(html,/CONFIRM &amp; SAVE/);
 assert.match(html,/OPEN EDITOR/);
 assert.match(html,/adminToken/);
});
test("Variables & Secrets page does not persist credentials in browser storage or render secret values",()=>{
 assert.doesNotMatch(html,/localStorage|sessionStorage/);
 assert.match(html,/Values are hidden/);
 assert.match(html,/autocomplete="new-password"/);
});
test("Variables & Secrets inline JavaScript parses",()=>{
 const scripts=[...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(x=>x[1]).filter(x=>x.trim());
 assert.equal(scripts.length,1);
 for(const source of scripts)new vm.Script(source);
});
