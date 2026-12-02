import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.mjs";
const env={AUTOBOT_API_TOKEN:"test-token",AUTOBOT_WORKSPACE_ID:"test-workspace"};
test("health is public",async()=>{const r=await worker.fetch(new Request("https://worker.test/health"),env);assert.equal(r.status,200);assert.equal((await r.json()).ok,true)});
test("connections requires bearer auth",async()=>{const r=await worker.fetch(new Request("https://worker.test/api/v1/connections"),env);assert.equal(r.status,401)});
test("invalid bearer token is rejected",async()=>{const r=await worker.fetch(new Request("https://worker.test/api/v1/connections",{headers:{authorization:"Bearer bad"}}),env);assert.equal(r.status,401)});
test("AI endpoint fails closed without binding",async()=>{const r=await worker.fetch(new Request("https://worker.test/api/v1/ai/plan",{method:"POST",headers:{authorization:"Bearer test-token","content-type":"application/json"},body:JSON.stringify({prompt:"Plan a feature"})}),env);assert.equal(r.status,503)});
test("OAuth start fails closed without client configuration",async()=>{const r=await worker.fetch(new Request("https://worker.test/api/v1/oauth/github/start",{method:"POST",headers:{authorization:"Bearer test-token"}}),env);assert.equal(r.status,503)});

test("browser session endpoint fails closed without a session cookie",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/auth/session"),env);
 assert.equal(r.status,401);
 assert.equal((await r.json()).authenticated,false);
});
test("GitHub browser OAuth start requires provider credentials and encryption key",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/auth/github/start?return_to=https%3A%2F%2Fpreview.autobot-staging-preview.pages.dev"),env);
 assert.equal(r.status,503);
});
test("GitLab browser OAuth start requires provider credentials and encryption key",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/auth/gitlab/start?return_to=https%3A%2F%2Fpreview.autobot-staging-preview.pages.dev"),env);
 assert.equal(r.status,503);
});
