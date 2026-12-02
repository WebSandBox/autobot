import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/_lib/worker-proxy.js";

test("Pages proxy keeps auth requests on the Pages origin and forwards session cookies", async()=>{
 const originalFetch=globalThis.fetch;
 let forwarded;
 globalThis.fetch=async request=>{forwarded=request;return new Response("ok",{status:200});};
 try{
  const request=new Request("https://preview.autobot-staging-preview.pages.dev/api/v1/auth/session",{headers:{cookie:"autobot_session=opaque",origin:"https://preview.autobot-staging-preview.pages.dev"}});
  const response=await onRequest({request});
  assert.equal(response.status,200);
  assert.equal(new URL(forwarded.url).origin,"https://websandbox-autobot-staging.websandbox-autobot-staging.workers.dev");
  assert.equal(new URL(forwarded.url).pathname,"/api/v1/auth/session");
  assert.equal(forwarded.headers.get("cookie"),"autobot_session=opaque");
  assert.equal(forwarded.redirect,"manual");
 }finally{globalThis.fetch=originalFetch;}
});

test("Pages proxy forwards POST JSON bodies and preserves manual redirects",async()=>{
 const originalFetch=globalThis.fetch;let forwarded;
 globalThis.fetch=async request=>{forwarded=request;return new Response(null,{status:204});};
 try{
  const request=new Request("https://preview.autobot-staging-preview.pages.dev/api/v1/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email:"a@gmail.com",password:"example-password"})});
  const response=await onRequest({request});
  assert.equal(response.status,204);
  assert.equal(forwarded.method,"POST");
  assert.deepEqual(await forwarded.json(),{email:"a@gmail.com",password:"example-password"});
  assert.equal(forwarded.redirect,"manual");
 }finally{globalThis.fetch=originalFetch;}
});

test("Pages proxy routes the GitHub browser OAuth callback on the Pages origin",async()=>{
 const originalFetch=globalThis.fetch;let forwarded;
 globalThis.fetch=async request=>{forwarded=request;return new Response(null,{status:302,headers:{location:"https://preview.autobot-staging-preview.pages.dev/" ,"set-cookie":"autobot_session=opaque; Path=/; HttpOnly; Secure; SameSite=Lax"}});};
 try{
  const request=new Request("https://feat-autobot-login-register.autobot-staging-preview.pages.dev/auth/github/callback?code=oauth-code&state=oauth-state",{headers:{cookie:"autobot_oauth_state=oauth-state"}});
  const response=await onRequest({request});
  assert.equal(new URL(forwarded.url).origin,"https://websandbox-autobot-staging.websandbox-autobot-staging.workers.dev");
  assert.equal(new URL(forwarded.url).pathname,"/auth/github/callback");
  assert.equal(new URL(forwarded.url).searchParams.get("code"),"oauth-code");
  assert.equal(forwarded.headers.get("cookie"),"autobot_oauth_state=oauth-state");
  assert.equal(response.status,302);
  assert.match(response.headers.get("set-cookie"),/autobot_session=opaque/);
 }finally{globalThis.fetch=originalFetch;}
});
