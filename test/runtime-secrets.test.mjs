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
const adminHeaders={"authorization":"Bearer test-token","origin":"https://preview.autobot-staging-preview.pages.dev","content-type":"application/json"};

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
 const save=await worker.fetch(new Request("https://worker.test/api/v1/admin/runtime-secrets/save",{method:"POST",headers:adminHeaders,body:JSON.stringify({values:{RESEND_API_KEY:secret,AUTH_EMAIL_FROM:"AutoBot <auth@example.com>"}})}),env);
 assert.equal(save.status,200);
 const saved=await save.json();
 assert.deepEqual(saved.savedNames.sort(),["AUTH_EMAIL_FROM","RESEND_API_KEY"]);
 assert.doesNotMatch(JSON.stringify(saved),/re_test_sensitive_value_123/);
 assert.notEqual(values.get("RESEND_API_KEY").ciphertext,secret);
 const status=await worker.fetch(new Request("https://worker.test/api/v1/admin/runtime-secrets/status",{headers:adminHeaders}),env);
 assert.equal(status.status,200);
 const statusBody=await status.json();
 assert.deepEqual(statusBody.configured.map(x=>x.name).sort(),["AUTH_EMAIL_FROM","RESEND_API_KEY"]);
 assert.doesNotMatch(JSON.stringify(statusBody),/re_test_sensitive_value_123/);
});

test("runtime secrets API rejects unsupported keys and empty payloads",async()=>{
 const {env}=vaultEnv();
 const unsupported=await worker.fetch(new Request("https://worker.test/api/v1/admin/runtime-secrets/save",{method:"POST",headers:adminHeaders,body:JSON.stringify({values:{AUTOBOT_API_TOKEN:"replacement"}})}),env);
 assert.equal(unsupported.status,503);
 const empty=await worker.fetch(new Request("https://worker.test/api/v1/admin/runtime-secrets/save",{method:"POST",headers:adminHeaders,body:JSON.stringify({values:{}})}),env);
 assert.equal(empty.status,400);
});
