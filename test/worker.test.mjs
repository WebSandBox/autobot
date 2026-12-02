import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.mjs";
const env={AUTOBOT_API_TOKEN:"test-token",AUTOBOT_WORKSPACE_ID:"test-workspace"};
test("health is public",async()=>{const r=await worker.fetch(new Request("https://worker.test/health"),env);assert.equal(r.status,200);assert.equal((await r.json()).ok,true)});
test("versioned API health alias is public",async()=>{const r=await worker.fetch(new Request("https://worker.test/api/health"),env);assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,service:"autobot-cloud-api-preview"})});
test("connections requires bearer auth",async()=>{const r=await worker.fetch(new Request("https://worker.test/api/v1/connections"),env);assert.equal(r.status,401)});
test("invalid bearer token is rejected",async()=>{const r=await worker.fetch(new Request("https://worker.test/api/v1/connections",{headers:{authorization:"Bearer bad"}}),env);assert.equal(r.status,401)});
test("AI endpoint requires a browser session before checking provider binding",async()=>{const r=await worker.fetch(new Request("https://worker.test/api/v1/ai/plan",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({prompt:"Plan a feature"})}),env);assert.equal(r.status,401)});
test("OAuth start fails closed without client configuration",async()=>{const r=await worker.fetch(new Request("https://worker.test/api/v1/oauth/github/start",{method:"POST",headers:{authorization:"Bearer test-token"}}),env);assert.equal(r.status,503)});

test("browser session endpoint fails closed without a session cookie",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/auth/session"),env);
 assert.equal(r.status,401);
 assert.equal((await r.json()).authenticated,false);
});
test("GitHub browser OAuth start requires provider credentials and encryption key",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/auth/github/start?return_to=https%3A%2F%2Fpreview.autobot-staging-preview.pages.dev"),env);
 assert.equal(r.status,302);
 assert.match(r.headers.get("location"),/github_not_configured/);
});
test("GitLab browser identity endpoints are disabled",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/auth/gitlab/start?return_to=https%3A%2F%2Fpreview.autobot-staging-preview.pages.dev"),env);
 assert.equal(r.status,404);
});

test("email registration requires the D1 auth database",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/auth/register",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:"dev@gmail.com",password:"correct horse battery"})}),env);
 assert.equal(r.status,503);
});
test("email login requires the D1 auth database",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:"dev@gmail.com",password:"correct horse battery"})}),env);
 assert.equal(r.status,503);
});

test("GitHub identity OAuth callback stays on the Pages origin for first-party cookies",async()=>{
 const db={prepare(){return {bind(){return {run:async()=>({meta:{changes:1}})}}}}};
 const key=btoa("12345678901234567890123456789012");
 const configured={...env,DB:db,GITHUB_AUTH_CLIENT_ID:"test-client-id",GITHUB_AUTH_CLIENT_SECRET:"test-client-secret",TOKEN_ENCRYPTION_KEY:key};
 const origin="https://feat-autobot-login-register.autobot-staging-preview.pages.dev";
 const r=await worker.fetch(new Request("https://worker.test/auth/github/start?return_to="+encodeURIComponent(origin),{headers:{origin}}),configured);
 assert.equal(r.status,302);
 const target=new URL(r.headers.get("location"));
 assert.equal(target.searchParams.get("redirect_uri"),origin+"/auth/github/callback");
 assert.ok(r.headers.get("set-cookie").includes("Path=/auth/github/callback"));
});

test("custom AutoBot domain uses oauth.autobot.ai callback and allows ask.autobot.ai return",async()=>{
 const db={prepare(){return {bind(){return {run:async()=>({meta:{changes:1}})}}}}};
 const key=btoa("12345678901234567890123456789012");
 const configured={...env,DB:db,DASHBOARD_ORIGIN:"https://feat-autobot-login-register.autobot-staging-preview.pages.dev",GITHUB_AUTH_CLIENT_ID:"test-client-id",GITHUB_AUTH_CLIENT_SECRET:"test-client-secret",TOKEN_ENCRYPTION_KEY:key};
 const r=await worker.fetch(new Request("https://oauth.autobot.ai/auth/github/start?return_to=https%3A%2F%2Fask.autobot.ai"),configured);
 assert.equal(r.status,302);
 const target=new URL(r.headers.get("location"));
 assert.equal(target.searchParams.get("redirect_uri"),"https://oauth.autobot.ai/oauth/callback/github");
 assert.ok(r.headers.get("set-cookie").includes("Path=/oauth/callback/github"));
});
test("dedicated browser OAuth callback route is registered",async()=>{
 const r=await worker.fetch(new Request("https://oauth.autobot.ai/oauth/callback/github"),env);
 assert.equal(r.status,400);
 assert.match(await r.text(),/Missing OAuth code or state/);
});

test("custom AutoBot dashboard origin is trusted for admin settings",async()=>{
 const db={prepare(){return {bind(){return {run:async()=>({meta:{changes:1}})}}}}};
 const configured={...env,DB:db};
 const r=await worker.fetch(new Request("https://worker.test/api/v1/admin/runtime-secrets/session",{method:"POST",headers:{origin:"https://ask.autobot.ai",authorization:"Bearer test-token"}}),configured);
 assert.equal(r.status,200);
});
test("custom AutoBot dashboard origin is used for email verification links",async()=>{
 const db={prepare(){return {bind(){return {first:async()=>null,run:async()=>({meta:{changes:1}})}}}}};
 const configured={...env,AUTOBOT_API_TOKEN:"test-root-secret-012345678901234567890123456789",DB:db,RESEND_API_KEY:"test-resend-key",AUTH_EMAIL_FROM:"AutoBot <noreply@example.com>"};
 const originalFetch=globalThis.fetch;
 let emailPayload=null;
 globalThis.fetch=async(url,init)=>{if(String(url)!=="https://api.resend.com/emails")throw new Error("Unexpected outbound request");emailPayload=JSON.parse(init.body);return new Response("{}",{status:200,headers:{"content-type":"application/json"}})};
 try {
  const r=await worker.fetch(new Request("https://worker.test/api/v1/auth/register",{method:"POST",headers:{origin:"https://ask.autobot.ai","content-type":"application/json"},body:JSON.stringify({email:"dev@example.com",password:"correct horse battery"})}),configured);
  assert.equal(r.status,201);
  assert.match(emailPayload.html,/https:\/\/ask\.autobot\.ai\/login\/\?verify=/);
 } finally { globalThis.fetch=originalFetch; }
});
