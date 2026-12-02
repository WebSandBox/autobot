import { LEASE_SECONDS, DEFAULT_MAX_ATTEMPTS, retryDecision, addSeconds } from "./policy.mjs";
const ALLOWED_ORIGINS = new Set(["https://websandbox.github.io","https://preview-autobot-staging.autobot-staging-preview.pages.dev","https://e5560234.autobot-staging-preview.pages.dev"]);
const now = () => new Date().toISOString();
let jwksPromise;
function decodePart(value) { return JSON.parse(atob(value.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(value.length/4)*4,"="))); }
async function verifyGitHubOidc(request) {
  try {
    const token=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,""), parts=token.split(".");
    if(parts.length!==3) return false;
    const header=decodePart(parts[0]), claims=decodePart(parts[1]), audiences=Array.isArray(claims.aud)?claims.aud:[claims.aud], ts=Date.now()/1000;
    if(header.alg!=="RS256"||!header.kid||claims.iss!=="https://token.actions.githubusercontent.com"||!audiences.includes("websandbox-autobot-staging")||claims.repository!=="WebSandBox/autobot"||!["refs/heads/preview/autobot-staging","refs/heads/feat/task-reliability-v2"].includes(claims.ref)||claims.workflow_ref!==`WebSandBox/autobot/.github/workflows/autobot-staging-runner.yml@${claims.ref}`||claims.event_name!=="push"||!claims.exp||claims.exp<ts||claims.nbf>ts+30) return false;
    if(!jwksPromise) jwksPromise=fetch("https://token.actions.githubusercontent.com/.well-known/jwks").then(r=>{if(!r.ok)throw new Error("OIDC keys unavailable");return r.json();}).catch(e=>{jwksPromise=null;throw e;});
    const jwk=(await jwksPromise).keys.find(k=>k.kid===header.kid); if(!jwk)return false;
    const key=await crypto.subtle.importKey("jwk",jwk,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
    const sig=Uint8Array.from(atob(parts[2].replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(parts[2].length/4)*4,"=")),c=>c.charCodeAt(0));
    return crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,sig,new TextEncoder().encode(parts[0]+"."+parts[1]));
  } catch { return false; }
}
function authorized(request,expected) {
  const supplied=(request.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
  if(!expected||supplied.length!==expected.length)return false;
  let diff=0; for(let i=0;i<supplied.length;i++)diff|=supplied.charCodeAt(i)^expected.charCodeAt(i);
  return diff===0;
}
async function readJson(request) {
  const body=await request.text(); if(new TextEncoder().encode(body).byteLength>32768)throw new Error("payload_too_large");
  try{return JSON.parse(body);}catch{throw new Error("invalid_json");}
}
function response(data,status,cors){return new Response(JSON.stringify(data),{status:status||200,headers:{"content-type":"application/json; charset=utf-8",...cors}});}
async function addEvent(db,id,event,detail=""){await db.prepare("INSERT INTO task_events(task_id,event,detail,created_at) VALUES(?,?,?,?)").bind(id,event,String(detail).slice(0,2000),now()).run();}
async function reclaimExpired(db) {
  const timestamp=now();
  const expired=await db.prepare("SELECT id,attempt_count,max_attempts,lease_token FROM tasks WHERE status='running' AND lease_expires_at IS NOT NULL AND lease_expires_at<=?").bind(timestamp).all();
  let reclaimed=0;
  for(const task of expired.results||[]){
    const d=retryDecision(task.attempt_count,task.max_attempts,"RUNNER_LEASE_EXPIRED"), status=d.retry?"queued":"failed", retryAt=d.retry?addSeconds(timestamp,d.delaySeconds):null;
    const updated=await db.prepare("UPDATE tasks SET status=?,error='Runner lease expired before completion.',last_error_code='RUNNER_LEASE_EXPIRED',next_retry_at=?,lease_owner=NULL,lease_token=NULL,lease_expires_at=NULL,last_heartbeat_at=NULL,updated_at=? WHERE id=? AND status='running' AND lease_token=? AND lease_expires_at<=? RETURNING id")
      .bind(status,retryAt,timestamp,task.id,task.lease_token,timestamp).first();
    if(updated){
      reclaimed++;
      await addEvent(db,task.id,"runner.lease_expired",JSON.stringify({attempt:task.attempt_count,maxAttempts:task.max_attempts,nextStatus:status,nextRetryAt:retryAt}));
      if(d.retry)await addEvent(db,task.id,"task.retry_scheduled",JSON.stringify({reason:"lease_expired",delaySeconds:d.delaySeconds,nextRetryAt:retryAt}));
      else await addEvent(db,task.id,"task.failed","Retry limit exhausted after lease expiry.");
    }
  }
  return reclaimed;
}
async function claimTask(db,runnerId,requestedTaskId="") {
  await reclaimExpired(db);
  const timestamp=now(), leaseToken=crypto.randomUUID(), expiresAt=addSeconds(timestamp,LEASE_SECONDS);
  const job=await db.prepare("UPDATE tasks SET status='running',attempt_count=attempt_count+1,lease_owner=?,lease_token=?,lease_expires_at=?,last_heartbeat_at=?,next_retry_at=NULL,updated_at=? WHERE id=(SELECT id FROM tasks WHERE status='queued' AND (next_retry_at IS NULL OR next_retry_at<=?) AND (?='' OR id=?) ORDER BY created_at LIMIT 1) AND status='queued' RETURNING id,title,prompt,plan,attempt_count,max_attempts,lease_expires_at")
    .bind(runnerId,leaseToken,expiresAt,timestamp,timestamp,timestamp,requestedTaskId,requestedTaskId).first();
  await db.prepare("INSERT INTO runner_heartbeats(runner_id,last_seen_at,metadata) VALUES(?,?,?) ON CONFLICT(runner_id) DO UPDATE SET last_seen_at=excluded.last_seen_at,metadata=excluded.metadata")
    .bind(runnerId,timestamp,JSON.stringify({source:"github-actions"})).run();
  if(!job)return {job:null};
  await addEvent(db,job.id,"runner.claimed",JSON.stringify({runnerId,attempt:job.attempt_count,maxAttempts:job.max_attempts,leaseExpiresAt:job.lease_expires_at}));
  return {job,leaseToken,leaseSeconds:LEASE_SECONDS};
}
export default {
 async fetch(request,env) {
  const url=new URL(request.url),origin=request.headers.get("Origin")||"",cors={"access-control-allow-origin":ALLOWED_ORIGINS.has(origin)?origin:"https://websandbox.github.io","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"authorization,content-type,x-runner-id","vary":"Origin"};
  const respond=(data,status=200)=>response(data,status,cors);
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(url.pathname==="/health"&&request.method==="GET")return respond({ok:true,service:"websandbox-autobot-staging",environment:"staging",database:!!env.DB,authConfigured:!!env.AUTOBOT_API_TOKEN,runnerAuth:"github-oidc",reliability:"lease-heartbeat-retry-v2",time:now()});
  const runnerRoute=url.pathname.startsWith("/internal/runner/");
  if(runnerRoute?!(await verifyGitHubOidc(request)):!authorized(request,env.AUTOBOT_API_TOKEN))return respond({error:"unauthorized"},401);
  const db=env.DB;
  try {
   if(url.pathname==="/api/v1/tasks"&&request.method==="GET"){
    const r=await db.prepare("SELECT id,title,status,attempt_count,max_attempts,next_retry_at,lease_expires_at,last_heartbeat_at,created_at,updated_at FROM tasks ORDER BY created_at DESC LIMIT 100").all();
    return respond({tasks:r.results||[]});
   }
   if(url.pathname==="/api/v1/tasks"&&request.method==="POST"){
    const data=await readJson(request),prompt=String(data.prompt||"").trim(); if(!prompt||prompt.length>12000)return respond({error:"invalid_prompt"},400);
    const id=crypto.randomUUID(),ts=now(),title=String(data.title||prompt.slice(0,80)).slice(0,120),max=Math.min(10,Math.max(1,Number(data.maxAttempts)||DEFAULT_MAX_ATTEMPTS));
    await db.prepare("INSERT INTO tasks(id,title,prompt,status,created_at,updated_at,max_attempts) VALUES(?,?,?,'created',?,?,?)").bind(id,title,prompt,ts,ts,max).run();
    await addEvent(db,id,"task.created","Created from dashboard");
    return respond({id,title,status:"created",max_attempts:max,created_at:ts},201);
   }
   const match=url.pathname.match(/^\/api\/v1\/tasks\/([0-9a-f-]+)(?:\/(plan|run|events))?$/i);
   if(match&&request.method==="GET"&&(!match[2]||match[2]==="events")){
    const exists=await db.prepare("SELECT id FROM tasks WHERE id=?").bind(match[1]).first(); if(!exists)return respond({error:"not_found"},404);
    if(match[2]==="events"){const r=await db.prepare("SELECT id,event,detail,created_at FROM task_events WHERE task_id=? ORDER BY id LIMIT 500").bind(match[1]).all();return respond({events:r.results||[]});}
    return respond({task:await db.prepare("SELECT * FROM tasks WHERE id=?").bind(match[1]).first()});
   }
   if(match&&request.method==="POST"&&match[2]==="plan"){
    const task=await db.prepare("SELECT id FROM tasks WHERE id=?").bind(match[1]).first();if(!task)return respond({error:"not_found"},404);
    const plan="Validation-only staging plan: fixed Node.js syntax validation and repository HTML proof checks. Prompt content is never executed as shell input. No production deploy, repository write, or merge.";
    await db.prepare("UPDATE tasks SET plan=?,status='planned',updated_at=? WHERE id=? AND status IN ('created','planned')").bind(plan,now(),match[1]).run();
    await addEvent(db,match[1],"task.planned","Fixed validation plan; no code executed");return respond({id:match[1],status:"planned",plan});
   }
   if(match&&request.method==="POST"&&match[2]==="run"){
    const task=await db.prepare("SELECT status,attempt_count,max_attempts FROM tasks WHERE id=?").bind(match[1]).first();if(!task)return respond({error:"not_found"},404);
    if(!["planned","created","failed"].includes(task.status))return respond({error:"invalid_state",status:task.status},409);
    if(Number(task.attempt_count)>=Number(task.max_attempts))return respond({error:"retry_limit_reached",attempts:task.attempt_count,max_attempts:task.max_attempts},409);
    const ts=now();await db.prepare("UPDATE tasks SET status='queued',next_retry_at=?,error=NULL,last_error_code=NULL,updated_at=? WHERE id=? AND status IN ('planned','created','failed')").bind(ts,ts,match[1]).run();
    await addEvent(db,match[1],"task.queued","Queued for isolated runner; bounded retry policy applies");return respond({id:match[1],status:"queued"});
   }
   if(url.pathname==="/internal/runner/claim"&&request.method==="POST"){
    const runnerId=String(request.headers.get("x-runner-id")||"github-actions").slice(0,100),data=await readJson(request),requestedTaskId=String(data.taskId||"");return respond(await claimTask(db,runnerId,requestedTaskId));
   }
   if(url.pathname==="/internal/runner/heartbeat"&&request.method==="POST"){
    const data=await readJson(request),id=String(data.id||""),leaseToken=String(data.leaseToken||""),runnerId=String(request.headers.get("x-runner-id")||"github-actions").slice(0,100);
    if(!id||!leaseToken)return respond({error:"invalid_heartbeat"},400);
    const ts=now(),expires=addSeconds(ts,LEASE_SECONDS);
    const updated=await db.prepare("UPDATE tasks SET last_heartbeat_at=?,lease_expires_at=?,updated_at=? WHERE id=? AND status='running' AND lease_owner=? AND lease_token=? AND lease_expires_at>? RETURNING id")
      .bind(ts,expires,ts,id,runnerId,leaseToken,ts).first();
    if(!updated)return respond({error:"lease_lost"},409);
    await db.prepare("INSERT INTO runner_heartbeats(runner_id,last_seen_at,metadata) VALUES(?,?,?) ON CONFLICT(runner_id) DO UPDATE SET last_seen_at=excluded.last_seen_at,metadata=excluded.metadata")
      .bind(runnerId,ts,JSON.stringify({source:"github-actions",taskId:id})).run();
    return respond({id,status:"running",lease_expires_at:expires,lease_seconds:LEASE_SECONDS});
   }
   if(url.pathname==="/internal/runner/complete"&&request.method==="POST"){
    const data=await readJson(request),id=String(data.id||""),leaseToken=String(data.leaseToken||""),runnerId=String(request.headers.get("x-runner-id")||"github-actions").slice(0,100);
    if(!id||!leaseToken)return respond({error:"missing_lease_credentials"},400);
    const status=data.status==="succeeded"?"succeeded":"failed",output=String(data.output||"").slice(0,20000),error=String(data.error||"").slice(0,4000),errorCode=String(data.errorCode||(status==="failed"?"RUNNER_FAILED":"")).slice(0,100),ts=now();
    const current=await db.prepare("SELECT attempt_count,max_attempts FROM tasks WHERE id=? AND status='running' AND lease_owner=? AND lease_token=? AND lease_expires_at>?").bind(id,runnerId,leaseToken,ts).first();
    if(!current)return respond({error:"lease_lost_or_expired"},409);
    if(status==="succeeded"){
     await db.prepare("UPDATE tasks SET status='succeeded',output=?,error=NULL,last_error_code=NULL,next_retry_at=NULL,lease_owner=NULL,lease_token=NULL,lease_expires_at=NULL,last_heartbeat_at=NULL,updated_at=? WHERE id=? AND status='running' AND lease_owner=? AND lease_token=?").bind(output,ts,id,runnerId,leaseToken).run();
     await addEvent(db,id,"runner.completed",JSON.stringify({status:"succeeded",attempt:current.attempt_count}));return respond({id,status:"succeeded"});
    }
    const d=retryDecision(current.attempt_count,current.max_attempts,errorCode),nextStatus=d.retry?"queued":"failed",retryAt=d.retry?addSeconds(ts,d.delaySeconds):null;
    await db.prepare("UPDATE tasks SET status=?,output=?,error=?,last_error_code=?,next_retry_at=?,lease_owner=NULL,lease_token=NULL,lease_expires_at=NULL,last_heartbeat_at=NULL,updated_at=? WHERE id=? AND status='running' AND lease_owner=? AND lease_token=?")
      .bind(nextStatus,output,error||"Runner reported failure.",errorCode,retryAt,ts,id,runnerId,leaseToken).run();
    await addEvent(db,id,"runner.completed",JSON.stringify({status:"failed",attempt:current.attempt_count,errorCode}));
    if(d.retry)await addEvent(db,id,"task.retry_scheduled",JSON.stringify({delaySeconds:d.delaySeconds,nextRetryAt:retryAt,attempt:current.attempt_count,maxAttempts:current.max_attempts}));
    else await addEvent(db,id,"task.failed","Retry limit exhausted.");
    return respond({id,status:nextStatus,attempt_count:current.attempt_count,max_attempts:current.max_attempts,next_retry_at:retryAt});
   }
   return respond({error:"not_found"},404);
  }catch(error){const m=String(error?.message||error),s=m==="invalid_json"?400:m==="payload_too_large"?413:500;return respond({error:s===500?"internal_error":m},s);}
 },
 async scheduled(_event,env,_ctx){await reclaimExpired(env.DB);}
};
