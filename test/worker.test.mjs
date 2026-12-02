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
 const configured={...env,AUTOBOT_API_TOKEN:"test-root-secret-012345678901234567890123456789",AUTH_PEPPER:"test-auth-pepper-secret-012345678901234567890123456789",DB:db,RESEND_API_KEY:"test-resend-key",AUTH_EMAIL_FROM:"AutoBot <noreply@example.com>"};
 const originalFetch=globalThis.fetch;
 let emailPayload=null;
 globalThis.fetch=async(url,init)=>{if(String(url)!=="https://api.resend.com/emails")throw new Error("Unexpected outbound request");emailPayload=JSON.parse(init.body);return new Response("{}",{status:200,headers:{"content-type":"application/json"}})};
 try {
  const r=await worker.fetch(new Request("https://worker.test/api/v1/auth/register",{method:"POST",headers:{origin:"https://ask.autobot.ai","content-type":"application/json"},body:JSON.stringify({email:"dev@example.com",password:"correct horse battery"})}),configured);
  assert.equal(r.status,201);
  assert.match(emailPayload.html,/https:\/\/ask\.autobot\.ai\/login\/\?verify=/);
 } finally { globalThis.fetch=originalFetch; }
});


test("email registration, verification, login, and browser session complete end-to-end",async()=>{
 const state={user:null,verification:null,session:null};
 const db={prepare(sql){return {bind(...args){return {
  first:async()=>{
   if(sql.startsWith("SELECT id,email_verified_at FROM auth_users"))return state.user?{id:state.user.id,email_verified_at:state.user.email_verified_at}:null;
   if(sql.startsWith("SELECT v.id,v.user_id,v.expires_at,u.email FROM auth_email_verifications"))return state.verification&&state.verification.token_hash===args[0]?{id:state.verification.id,user_id:state.verification.user_id,expires_at:state.verification.expires_at,email:state.user.email}:null;
   if(sql.startsWith("SELECT id,password_hash,password_salt,email_verified_at FROM auth_users"))return state.user&&state.user.email===args[0]?{id:state.user.id,password_hash:state.user.password_hash,password_salt:state.user.password_salt,email_verified_at:state.user.email_verified_at}:null;
   if(sql.startsWith("SELECT s.id,s.user_id,s.csrf_token,s.expires_at,u.email"))return state.session&&state.session.session_hash===args[0]?{id:state.session.id,user_id:state.session.user_id,csrf_token:state.session.csrf_token,expires_at:state.session.expires_at,email:state.user.email,display_name:state.user.display_name,avatar_url:null}:null;
   return null;
  },
  run:async()=>{
   if(sql.startsWith("INSERT INTO auth_users"))state.user={id:args[0],email:args[1],display_name:args[2],password_hash:args[3],password_salt:args[4],email_verified_at:null};
   else if(sql.startsWith("DELETE FROM auth_email_verifications WHERE user_id"))state.verification=null;
   else if(sql.startsWith("INSERT INTO auth_email_verifications"))state.verification={id:args[0],user_id:args[1],token_hash:args[2],expires_at:args[4]};
   else if(sql.startsWith("UPDATE auth_users SET email_verified_at"))state.user.email_verified_at=args[0];
   else if(sql.startsWith("DELETE FROM auth_email_verifications WHERE id"))state.verification=null;
   else if(sql.startsWith("INSERT INTO auth_user_sessions"))state.session={id:args[0],user_id:args[1],session_hash:args[2],csrf_token:args[3],expires_at:args[5]};
   return {meta:{changes:1}};
  }
 };}}}};
 const configured={...env,AUTOBOT_API_TOKEN:"test-root-secret-012345678901234567890123456789",AUTH_PEPPER:"test-auth-pepper-secret-012345678901234567890123456789",DB:db,RESEND_API_KEY:"test-resend-key",AUTH_EMAIL_FROM:"AutoBot <noreply@example.com>"};
 const originalFetch=globalThis.fetch;
 let emailPayload=null;
 globalThis.fetch=async(url,init)=>{
  assert.equal(String(url),"https://api.resend.com/emails");
  emailPayload=JSON.parse(init.body);
  return new Response("{}",{status:200,headers:{"content-type":"application/json"}});
 };
 try{
  const email="auth-flow@example.invalid",password="Correct-Preview-Password-2026!";
  const register=await worker.fetch(new Request("https://worker.test/api/v1/auth/register",{method:"POST",headers:{origin:"https://ask.autobot.ai","content-type":"application/json"},body:JSON.stringify({email,password})}),configured);
  assert.equal(register.status,201);
  assert.equal(state.user.email,email);
  assert.ok(state.verification);
  const originalPasswordHash=state.user.password_hash;
  const duplicate=await worker.fetch(new Request("https://worker.test/api/v1/auth/register",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,password:"Different-Attacker-Password-2026!"})}),configured);
  assert.equal(duplicate.status,202);
  assert.equal(state.user.password_hash,originalPasswordHash);
  const link=emailPayload.html.match(/href="([^"]+)"/)?.[1];
  assert.ok(link);
  const token=new URL(link).searchParams.get("verify");
  assert.ok(token);
  const blockedLogin=await worker.fetch(new Request("https://worker.test/api/v1/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,password})}),configured);
  assert.equal(blockedLogin.status,403);
  assert.match((await blockedLogin.json()).error,/Verify your email/);
  const verify=await worker.fetch(new Request("https://worker.test/api/v1/auth/verify-email",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token})}),configured);
  assert.equal(verify.status,200);
  assert.deepEqual(await verify.json(),{verified:true});
  const replay=await worker.fetch(new Request("https://worker.test/api/v1/auth/verify-email",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({token})}),configured);
  assert.equal(replay.status,400);
  const login=await worker.fetch(new Request("https://worker.test/api/v1/auth/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,password})}),configured);
  assert.equal(login.status,200);
  assert.deepEqual(await login.json(),{authenticated:true});
  const cookie=login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie?.startsWith("autobot_session="));
  const session=await worker.fetch(new Request("https://worker.test/api/v1/auth/session",{headers:{cookie}}),configured);
  assert.equal(session.status,200);
  const sessionBody=await session.json();
  assert.equal(sessionBody.authenticated,true);
  assert.equal(sessionBody.user.email,email);
 } finally {globalThis.fetch=originalFetch;}
});
