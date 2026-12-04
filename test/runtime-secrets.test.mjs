import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.mjs";

function vaultEnv(){
 const values=new Map();
 const db={prepare(sql){const statement={bind(...args){return {
  run:async()=>{if(sql.startsWith("INSERT INTO autobot_runtime_secrets"))values.set(args[0],{name:args[0],ciphertext:args[1],iv:args[2],updated_at:args[3]});return {meta:{changes:1}}},
  all:async()=>({results:[...values.values()].map(({name,updated_at})=>({name,updated_at}))}),
  first:async()=>values.get(args[0])||null
 };}};statement.all=async()=>({results:[...values.values()].map(({name,updated_at})=>({name,updated_at}))});statement.first=async()=>null;return statement;}};
 return {env:{AUTOBOT_API_TOKEN:"test-token",DB:db},values};
}
const adminHeaders={"authorization":"Bearer test-token","origin":"https://feat-autobot-preview-http-sm.autobot-8wh.pages.dev","x-forwarded-host":"feat-autobot-preview-http-sm.autobot-8wh.pages.dev","content-type":"application/json"};

test("runtime secrets status requires the staging admin token",async()=>{
 const {env}=vaultEnv();
 const r=await worker.fetch(new Request("https://worker.test/api/v1/admin/runtime-secrets/status",{headers:{origin:adminHeaders.origin}}),env);
 assert.equal(r.status,401);
});

test("runtime secrets endpoint rejects untrusted browser origins",async()=>{
 const {env}=vaultEnv();
 const r=await worker.fetch(new Request("https://worker.test/api/v1/admin/runtime-secrets/status",{headers:{...adminHeaders,origin:"https://attacker.example"}}),env);
 assert.equal(r.status,401);
});

test("runtime secrets are encrypted at rest and never returned to the client",async()=>{
 const {env,values}=vaultEnv();
 const secret="re_test_sensitive_value_123";
 const encryptionKey=btoa("12345678901234567890123456789012");
 const configValues={GITHUB_AUTH_CLIENT_ID:"github-client",GITHUB_AUTH_CLIENT_SECRET:secret,TOKEN_ENCRYPTION_KEY:encryptionKey,DASHBOARD_ORIGIN:"https://feat-autobot-preview-http-sm.autobot-8wh.pages.dev",WORKER_ORIGIN:"https://worker.autobot-staging-preview.workers.dev"};
 const save=await worker.fetch(new Request("https://worker.test/api/v1/admin/runtime-secrets/save",{method:"POST",headers:adminHeaders,body:JSON.stringify({values:configValues})}),env);
 assert.equal(save.status,200);
 const saved=await save.json();
 assert.deepEqual(saved.savedNames.sort(),["DASHBOARD_ORIGIN","GITHUB_AUTH_CLIENT_ID","GITHUB_AUTH_CLIENT_SECRET","TOKEN_ENCRYPTION_KEY","WORKER_ORIGIN"]);
 assert.doesNotMatch(JSON.stringify(saved),/re_test_sensitive_value_123/);
 assert.notEqual(values.get("GITHUB_AUTH_CLIENT_SECRET").ciphertext,secret);
 const status=await worker.fetch(new Request("https://worker.test/api/v1/admin/runtime-secrets/status",{headers:adminHeaders}),env);
 assert.equal(status.status,200);
 const statusBody=await status.json();
 assert.deepEqual(statusBody.configured.map(x=>x.name).sort(),["DASHBOARD_ORIGIN","GITHUB_AUTH_CLIENT_ID","GITHUB_AUTH_CLIENT_SECRET","TOKEN_ENCRYPTION_KEY","WORKER_ORIGIN"]);
 assert.doesNotMatch(JSON.stringify(statusBody),/re_test_sensitive_value_123/);
 const origin="https://feat-autobot-preview-http-sm.autobot-8wh.pages.dev";
 const oauth=await worker.fetch(new Request("https://worker.test/auth/github/start?return_to="+encodeURIComponent(origin),{headers:{origin}}),env);
 assert.equal(oauth.status,302);
 assert.equal(new URL(oauth.headers.get("location")).searchParams.get("client_id"),"github-client");
 assert.equal(new URL(oauth.headers.get("location")).searchParams.get("redirect_uri"),"https://autobot.ocodejs.id.vn/auth/github/callback");
 const connectionOAuth=await worker.fetch(new Request("https://worker.test/api/v1/oauth/github/start",{method:"POST",headers:adminHeaders}),env);
 assert.equal(connectionOAuth.status,200);
 const connectionOAuthBody=await connectionOAuth.json();
 const connectionAuthorization=new URL(connectionOAuthBody.authorization_url);
 assert.equal(connectionAuthorization.searchParams.get("client_id"),"github-client");
 assert.equal(connectionAuthorization.searchParams.get("redirect_uri"),"https://feat-autobot-preview-http-sm.autobot-8wh.pages.dev/oauth/github/callback");
});

test("runtime secrets API rejects unsupported keys and empty payloads",async()=>{
 const {env}=vaultEnv();
 const unsupported=await worker.fetch(new Request("https://worker.test/api/v1/admin/runtime-secrets/save",{method:"POST",headers:adminHeaders,body:JSON.stringify({values:{AUTOBOT_API_TOKEN:"replacement"}})}),env);
 assert.equal(unsupported.status,503);
 const empty=await worker.fetch(new Request("https://worker.test/api/v1/admin/runtime-secrets/save",{method:"POST",headers:adminHeaders,body:JSON.stringify({values:{}})}),env);
 assert.equal(empty.status,400);
});
