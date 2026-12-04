import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.mjs";
const env={AUTOBOT_API_TOKEN:"test-token",AUTOBOT_WORKSPACE_ID:"test-workspace"};
test("health is public",async()=>{const r=await worker.fetch(new Request("https://worker.test/health"),env);assert.equal(r.status,200);assert.equal((await r.json()).ok,true)});
test("versioned API health alias is public",async()=>{const r=await worker.fetch(new Request("https://worker.test/api/health"),env);assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true,service:"autobot-cloud-api-preview"})});
test("integration catalog requires workspace authentication",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/integrations"),env);
 assert.equal(r.status,401);
});
test("authenticated workspace can read integration catalog metadata",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/integrations",{headers:{authorization:"Bearer test-token"}}),env);
 assert.equal(r.status,200);
 const body=await r.json();
 assert.equal(body.version,1);
 assert.ok(body.integrations.some(item=>item.id==="ai-sdk-starter-xai"));
 assert.ok(body.integrations.some(item=>item.id==="vercel-multi-project-platform"));
 assert.equal(body.integrations.find(item=>item.id==="vercel-multi-project-platform").safety.productionEnabled,false);
 assert.ok(body.integrations.some(item=>item.id==="personal-agent-template"));
 assert.ok(body.integrations.some(item=>item.id==="paseo-vercel-sandbox"));
 assert.ok(body.integrations.some(item=>item.id==="coding-agent-template"));
 assert.ok(body.integrations.some(item=>item.id==="fx0"));
 assert.ok(body.integrations.some(item=>item.id==="v0-platform-sdk"));
});
test("integration readiness reports credential presence without returning secret values",async()=>{
 const configured={...env,XAI_API_KEY:"do-not-return-this-secret"};
 const r=await worker.fetch(new Request("https://worker.test/api/v1/integrations",{headers:{authorization:"Bearer test-token"}}),configured);
 assert.equal(r.status,200);
 const body=await r.json();
 const xai=body.integrations.find(item=>item.id==="ai-sdk-starter-xai");
 assert.equal(xai.credentials.find(item=>item.name==="XAI_API_KEY").configured,true);
 assert.equal(xai.enabled,false);
 assert.equal(xai.canToggle,false);
 assert.equal(JSON.stringify(body).includes("do-not-return-this-secret"),false);
});
test("v0 integration never exposes its API key in the catalog",async()=>{
 const configured={...env,V0_API_KEY:"v0-test-secret-must-not-leak"};
 const r=await worker.fetch(new Request("https://worker.test/api/v1/integrations",{headers:{authorization:"Bearer test-token"}}),configured);
 assert.equal(r.status,200);
 const body=await r.json();
 const v0=body.integrations.find(item=>item.id==="v0-platform-sdk");
 assert.equal(v0.credentials.find(item=>item.name==="V0_API_KEY").configured,true);
 assert.equal(JSON.stringify(body).includes("v0-test-secret-must-not-leak"),false);
});
test("v0 OIDC smoke endpoint rejects unauthenticated public requests",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/v0/smoke",{method:"POST"}),{...env,V0_API_KEY:"configured"});
 assert.equal(r.status,401);
});
test("v0 OIDC smoke endpoint does not accept the ordinary AutoBot service bearer token",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/v0/smoke",{method:"POST",headers:{authorization:"Bearer test-token"}}),{...env,V0_API_KEY:"configured"});
 assert.equal(r.status,401);
});
test("v0 OIDC smoke endpoint is POST-only",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/v0/smoke"),env);
 assert.equal(r.status,405);
});
test("v0 chat creation rejects service bearer tokens to prevent unattended billable calls",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/v0/chats",{method:"POST",headers:{authorization:"Bearer test-token","content-type":"application/json"},body:JSON.stringify({message:"Build a landing page"})}),{...env,V0_API_KEY:"configured"});
 assert.equal(r.status,403);
});
test("v0 chat creation requires V0_API_KEY and a CSRF-protected browser session",async()=>{
 const db={prepare(){return {bind(){return {first:async()=>({id:"session-1",user_id:"user-1",csrf_token:"csrf-valid",expires_at:"2099-01-01T00:00:00.000Z"})}}}}};
 const configured={...env,DB:db};
 const r=await worker.fetch(new Request("https://worker.test/api/v1/v0/chats",{method:"POST",headers:{cookie:"autobot_session=browser-token","x-csrf-token":"csrf-valid","content-type":"application/json"},body:JSON.stringify({message:"Build a landing page"})}),configured);
 assert.equal(r.status,503);
 assert.match((await r.json()).error,/V0_API_KEY/);
});
test("v0 chat creation validates the message before loading the SDK",async()=>{
 const db={prepare(){return {bind(){return {first:async()=>({id:"session-1",user_id:"user-1",csrf_token:"csrf-valid",expires_at:"2099-01-01T00:00:00.000Z"})}}}}};
 const configured={...env,DB:db,V0_API_KEY:"configured"};
 const r=await worker.fetch(new Request("https://worker.test/api/v1/v0/chats",{method:"POST",headers:{cookie:"autobot_session=browser-token","x-csrf-token":"csrf-valid","content-type":"application/json"},body:JSON.stringify({message:"   "})}),configured);
 assert.equal(r.status,400);
});
test("connections requires bearer auth",async()=>{const r=await worker.fetch(new Request("https://worker.test/api/v1/connections"),env);assert.equal(r.status,401)});
test("invalid bearer token is rejected",async()=>{const r=await worker.fetch(new Request("https://worker.test/api/v1/connections",{headers:{authorization:"Bearer bad"}}),env);assert.equal(r.status,401)});
test("AI endpoint requires a browser session before checking provider binding",async()=>{const r=await worker.fetch(new Request("https://worker.test/api/v1/ai/plan",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({prompt:"Plan a feature"})}),env);assert.equal(r.status,401)});
test("OAuth start fails closed without client configuration",async()=>{const r=await worker.fetch(new Request("https://worker.test/api/v1/oauth/github/start",{method:"POST",headers:{authorization:"Bearer test-token"}}),env);assert.equal(r.status,503)});

test("browser session endpoint fails closed without a session cookie",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/auth/session"),env);
 assert.equal(r.status,401);
 assert.equal((await r.json()).authenticated,false);
});
test("GitHub browser OAuth start accepts the canonical dashboard origin",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/auth/github/start?return_to=https%3A%2F%2Fautobot.ocodejs.id.vn"),env);
 assert.equal(r.status,302);
 assert.match(r.headers.get("location"),/github_not_configured/);
});
test("GitHub browser OAuth start accepts only the AutoBot Pages project preview origin",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/auth/github/start?return_to=https%3A%2F%2Ffeat-autobot-preview-http-sm.autobot-8wh.pages.dev"),env);
 assert.equal(r.status,302);
 assert.match(r.headers.get("location"),/github_not_configured/);
});
test("GitHub browser OAuth start rejects unrelated Pages origins",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/auth/github/start?return_to=https%3A%2F%2Frandom-branch.autobot-8wh.pages.dev"),env);
 assert.equal(r.status,400);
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
 const origin="https://feat-autobot-preview-http-sm.autobot-8wh.pages.dev";
 const r=await worker.fetch(new Request("https://worker.test/auth/github/start?return_to="+encodeURIComponent(origin),{headers:{origin}}),configured);
 assert.equal(r.status,302);
 const target=new URL(r.headers.get("location"));
 assert.equal(target.searchParams.get("redirect_uri"),"https://autobot.ocodejs.id.vn/auth/github/callback");
 assert.ok(r.headers.get("set-cookie").includes("Path=/auth/github/callback"));
});

test("custom AutoBot domain uses oauth.autobot.ai callback and allows ask.autobot.ai return",async()=>{
 const db={prepare(){return {bind(){return {run:async()=>({meta:{changes:1}})}}}}};
 const key=btoa("12345678901234567890123456789012");
 const configured={...env,DB:db,DASHBOARD_ORIGIN:"https://feat-autobot-preview-http-sm.autobot-8wh.pages.dev",GITHUB_AUTH_CLIENT_ID:"test-client-id",GITHUB_AUTH_CLIENT_SECRET:"test-client-secret",TOKEN_ENCRYPTION_KEY:key};
 const r=await worker.fetch(new Request("https://oauth.autobot.ai/auth/github/start?return_to=https%3A%2F%2Fask.autobot.ai"),configured);
 assert.equal(r.status,302);
 const target=new URL(r.headers.get("location"));
 assert.equal(target.searchParams.get("redirect_uri"),"https://autobot.ocodejs.id.vn/auth/github/callback");
 assert.ok(r.headers.get("set-cookie").includes("Path=/auth/github/callback"));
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
test("password registration and login work without an email provider",async()=>{
 const state={user:null,session:null};
 const db={prepare(sql){return {bind(...args){return {
  first:async()=>{
   if(sql.startsWith("SELECT id FROM auth_users"))return state.user?{id:state.user.id}:null;
   if(sql.startsWith("SELECT id,password_hash,password_salt FROM auth_users"))return state.user&&state.user.email===args[0]?{id:state.user.id,password_hash:state.user.password_hash,password_salt:state.user.password_salt}:null;
   if(sql.startsWith("SELECT s.id,s.user_id,s.csrf_token,s.expires_at,u.email"))return state.session&&state.session.session_hash===args[0]?{id:state.session.id,user_id:state.session.user_id,csrf_token:state.session.csrf_token,expires_at:state.session.expires_at,email:state.user.email,display_name:state.user.display_name,avatar_url:null}:null;
   return null;
  },
  run:async()=>{
   if(sql.startsWith("INSERT INTO auth_users"))state.user={id:args[0],email:args[1],display_name:args[2],password_hash:args[3],password_salt:args[4],email_verified_at:null};
   else if(sql.startsWith("INSERT INTO auth_user_sessions"))state.session={id:args[0],user_id:args[1],session_hash:args[2],csrf_token:args[3],expires_at:args[5]};
   return {meta:{changes:1}};
  }
 };}}}};
 const configured={...env,AUTH_PEPPER:"test-auth-pepper-secret-012345678901234567890123456789",DB:db};
 const email="auth-flow@example.invalid",password="Correct-Preview-Password-2026!";
 const register=await worker.fetch(new Request("https://worker.test/api/v1/auth/register",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,password})}),configured);
 assert.equal(register.status,201);
 assert.equal(state.user.email,email);
 assert.equal(state.user.email_verified_at,null);
 const duplicate=await worker.fetch(new Request("https://worker.test/api/v1/auth/register",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({email,password})}),configured);
 assert.equal(duplicate.status,409);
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
});


test("browser sessions are scoped to the authenticated user's workspace",async()=>{
 const token="browser-session-token";
 const observed=[];
 const db={prepare(sql){return {bind(...args){return {
  first:async()=>({id:"session-1",user_id:"user-123",csrf_token:"csrf",expires_at:"2099-01-01T00:00:00.000Z",email:"user@example.invalid",display_name:"User",avatar_url:null}),
  all:async()=>{observed.push({sql,args});return {results:[]};}
 };}}}};
 const configured={...env,DB:db};
 const r=await worker.fetch(new Request("https://worker.test/api/v1/connections",{headers:{cookie:"autobot_session="+token}}),configured);
 assert.equal(r.status,200);
 assert.equal(observed.length,1);
 assert.equal(observed[0].args[0],"user:user-123");
});

test("different browser users cannot share a repository workspace",async()=>{
 const observed=[];
 let activeUser="user-a";
 const db={prepare(sql){return {bind(...args){return {
  first:async()=>({id:"session-1",user_id:activeUser,csrf_token:"csrf",expires_at:"2099-01-01T00:00:00.000Z",email:"user@example.invalid",display_name:"User",avatar_url:null}),
  all:async()=>{observed.push(args[0]);return {results:[]};}
 };}}}};
 const configured={...env,DB:db};
 for(const user of ["user-a","user-b"]){
  activeUser=user;
  const r=await worker.fetch(new Request("https://worker.test/api/v1/connections",{headers:{cookie:"autobot_session="+user}}),configured);
  assert.equal(r.status,200);
 }
 assert.deepEqual(observed,["user:user-a","user:user-b"]);
});

test("service bearer token retains its configured workspace scope",async()=>{
 const observed=[];
 const db={prepare(){return {bind(...args){return {all:async()=>{observed.push(args[0]);return {results:[]};}};}}}};
 const configured={...env,DB:db};
 const r=await worker.fetch(new Request("https://worker.test/api/v1/connections",{headers:{authorization:"Bearer test-token"}}),configured);
 assert.equal(r.status,200);
 assert.deepEqual(observed,["test-workspace"]);
});


test("browser-authenticated OAuth mutations require the session CSRF token",async()=>{
 const db={prepare(){return {bind(){return {
  first:async()=>({id:"session-1",user_id:"user-123",csrf_token:"csrf-valid",expires_at:"2099-01-01T00:00:00.000Z",email:"user@example.invalid",display_name:"User",avatar_url:null})
 };}}}};
 const configured={...env,DB:db};
 const r=await worker.fetch(new Request("https://worker.test/api/v1/oauth/github/start",{method:"POST",headers:{cookie:"autobot_session=browser-token"}}),configured);
 assert.equal(r.status,403);
 assert.match((await r.json()).error,/CSRF/);
});


test("browser users cannot read another workspace's connection repositories",async()=>{
 const lookups=[];
 const db={prepare(sql){return {bind(...args){return {
  first:async()=>{
   if(sql.startsWith("SELECT s.id,s.user_id,s.csrf_token"))return {id:"session-1",user_id:"user-123",csrf_token:"csrf",expires_at:"2099-01-01T00:00:00.000Z",email:"user@example.invalid",display_name:"User",avatar_url:null};
   lookups.push({sql,args});
   return null;
  }
 };}}}};
 const configured={...env,DB:db};
 const r=await worker.fetch(new Request("https://worker.test/api/v1/connections/foreign-connection/repositories",{headers:{cookie:"autobot_session=browser-token"}}),configured);
 assert.equal(r.status,404);
 assert.equal(lookups.length,1);
 assert.deepEqual(lookups[0].args,["foreign-connection","user:user-123"]);
});


test("browser OAuth rejects unlisted Pages Preview origins",async()=>{
 const origin="https://random-branch.pages.dev";
 const r=await worker.fetch(new Request("https://worker.test/auth/github/start?return_to="+encodeURIComponent(origin)),env);
 assert.equal(r.status,400);
});

test("CORS allows only the configured Dashboard and first-party Ask origins",async()=>{
 const allowedOrigin="https://feat-autobot-preview-http-sm.autobot-8wh.pages.dev";
 const allowed=await worker.fetch(new Request("https://worker.test/api/health",{headers:{origin:allowedOrigin}}),env);
 assert.equal(allowed.headers.get("access-control-allow-origin"),allowedOrigin);
 const denied=await worker.fetch(new Request("https://worker.test/api/health",{headers:{origin:"https://random-branch.autobot-staging-preview.pages.dev"}}),env);
 assert.equal(denied.headers.get("access-control-allow-origin"),null);
});

test("admin API rejects unlisted Pages Preview origins even with the service token",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/admin/runtime-secrets/status",{headers:{authorization:"Bearer test-token",origin:"https://random-branch.autobot-staging-preview.pages.dev"}}),env);
 assert.equal(r.status,401);
});


test("approval routes reject unauthenticated requests",async()=>{
 const cases=[
  ["/api/v1/approvals",{repository_id:"repo",action:"create_branch",base_ref:"main",target_branch:"feature/test",payload:{}}],
  ["/api/v1/approvals/approval-1/decision",{decision:"approve"}],
  ["/api/v1/workflows/workflow-1/execute",{}]
 ];
 for(const [path,body] of cases){
  const r=await worker.fetch(new Request("https://worker.test"+path,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}),env);
  assert.equal(r.status,401);
 }
});
test("approval creation rejects the disabled merge action before database access",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/approvals",{method:"POST",headers:{authorization:"Bearer test-token","content-type":"application/json"},body:JSON.stringify({repository_id:"repo",action:"merge",base_ref:"main",target_branch:"main",payload:{}})}),env);
 assert.equal(r.status,400);
});
test("approval browser mutations require CSRF",async()=>{
 const db={prepare(){return {bind(){return {first:async()=>({id:"s1",user_id:"u1",csrf_token:"valid",expires_at:"2099-01-01T00:00:00.000Z"})}}}}};
 const configured={...env,DB:db};
 const r=await worker.fetch(new Request("https://worker.test/api/v1/approvals",{method:"POST",headers:{cookie:"autobot_session=browser-token","content-type":"application/json"},body:JSON.stringify({repository_id:"repo",action:"create_branch",base_ref:"main",target_branch:"feature/test",payload:{}})}),configured);
 assert.equal(r.status,403);
});


test("service bearer tokens cannot make human approval decisions",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/approvals/approval-1/decision",{method:"POST",headers:{authorization:"Bearer test-token","content-type":"application/json"},body:JSON.stringify({decision:"approve"})}),env);
 assert.equal(r.status,403);
});


test("approval inbox requires authentication",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/approvals"),env);
 assert.equal(r.status,401);
});

test("approval inbox is scoped to the authenticated service workspace",async()=>{
 const observed=[];
 const db={prepare(sql){return {bind(...args){return {all:async()=>{observed.push({sql,args});return {results:[]};}};}}}};
 const configured={...env,DB:db};
 const r=await worker.fetch(new Request("https://worker.test/api/v1/approvals",{headers:{authorization:"Bearer test-token"}}),configured);
 assert.equal(r.status,200);
 assert.deepEqual(await r.json(),{approvals:[]});
 assert.equal(observed.length,1);
 assert.deepEqual(observed[0].args,["test-workspace"]);
 assert.match(observed[0].sql,/approval_execution_intents/);
});

test("GitLab provider OAuth requests the API scope required by approved writes",async()=>{
 const db={prepare(){return {bind(){return {run:async()=>({meta:{changes:1}})}}}}};
 const encryptionKey=btoa("12345678901234567890123456789012");
 const configured={...env,DB:db,GITLAB_AUTH_CLIENT_ID:"gitlab-preview-client",TOKEN_ENCRYPTION_KEY:encryptionKey,WORKER_ORIGIN:"https://worker-preview.example.invalid"};
 const r=await worker.fetch(new Request("https://worker.test/api/v1/oauth/gitlab/start",{
  method:"POST",headers:{authorization:"Bearer test-token"}
 }),configured);
 assert.equal(r.status,200);
 const body=await r.json();
 const authorization=new URL(body.authorization_url);
 assert.equal(authorization.searchParams.get("scope"),"api");
 assert.equal(authorization.searchParams.get("code_challenge_method"),"S256");
});

test("Preview deployment status requires a signed-in browser session",async()=>{
 const r=await worker.fetch(new Request("https://worker.test/api/v1/deployments/preview/status"),env);
 assert.equal(r.status,401);
});
test("Preview deployment execution fails closed when Cloudflare token is not configured",async()=>{
 const db={prepare(sql){return {bind(){return {first:async()=>({id:"session-1",user_id:"user-1",csrf_token:"csrf-1",expires_at:"2099-01-01T00:00:00.000Z",email:"user@example.invalid",display_name:"User",avatar_url:null})}}}}};
 const configured={...env,DB:db};
 const r=await worker.fetch(new Request("https://worker.test/api/v1/deployments/preview",{method:"POST",headers:{cookie:"autobot_session=preview-session",origin:"https://feat-autobot-preview-http-sm.autobot-8wh.pages.dev","x-csrf-token":"csrf-1","content-type":"application/json"},body:JSON.stringify({commit_sha:"a".repeat(40)})}),configured);
 assert.equal(r.status,503);
 assert.match((await r.json()).error,/CLOUDFLARE_PAGES_API_TOKEN/);
});
test("Preview deployment execution rejects invalid commit SHA before any provider request",async()=>{
 const db={prepare(sql){return {bind(){return {first:async()=>({id:"session-1",user_id:"user-1",csrf_token:"csrf-1",expires_at:"2099-01-01T00:00:00.000Z",email:"user@example.invalid",display_name:"User",avatar_url:null})}}}}};
 const configured={...env,DB:db,CLOUDFLARE_PAGES_API_TOKEN:"configured-only-for-test"};
 const r=await worker.fetch(new Request("https://worker.test/api/v1/deployments/preview",{method:"POST",headers:{cookie:"autobot_session=preview-session",origin:"https://feat-autobot-preview-http-sm.autobot-8wh.pages.dev","x-csrf-token":"csrf-1","content-type":"application/json"},body:JSON.stringify({commit_sha:"invalid"})}),configured);
 assert.equal(r.status,400);
});
