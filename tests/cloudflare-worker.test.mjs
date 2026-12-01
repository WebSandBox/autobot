import test from "node:test";
import assert from "node:assert/strict";
import worker from "../cloudflare/worker.mjs";

class FakeD1 {
  constructor() { this.tasks = new Map(); this.events = []; this.nextEvent = 1; }
  prepare(sql) { return new FakeStatement(this, sql); }
}
class FakeStatement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  async run() {
    const v = this.values, sql = this.sql;
    if (sql.startsWith("INSERT INTO tasks")) {
      this.db.tasks.set(v[0], { id:v[0], title:v[1], prompt:v[2], status:"created", created_at:v[3], updated_at:v[4], plan:null, output:null, error:null });
    } else if (sql.startsWith("INSERT INTO task_events")) {
      this.db.events.push({ id:this.db.nextEvent++, task_id:v[0], event:v[1], detail:v[2], created_at:v[3] });
    } else if (sql.startsWith("UPDATE tasks SET plan=")) {
      const task=this.db.tasks.get(v[2]); if(task) Object.assign(task,{plan:v[0],status:"planned",updated_at:v[1]});
    } else if (sql.startsWith("UPDATE tasks SET status='queued'")) {
      const task=this.db.tasks.get(v[1]); if(task) Object.assign(task,{status:"queued",updated_at:v[0]});
    }
    return { success:true };
  }
  async first() {
    const v=this.values, sql=this.sql;
    if (sql.startsWith("SELECT * FROM tasks")) return this.db.tasks.get(v[0]) || null;
    if (sql.startsWith("SELECT id FROM tasks")) return this.db.tasks.has(v[0]) ? {id:v[0]} : null;
    if (sql.startsWith("SELECT status FROM tasks")) {
      const task=this.db.tasks.get(v[0]); return task ? {status:task.status} : null;
    }
    return null;
  }
  async all() {
    const v=this.values, sql=this.sql;
    if (sql.startsWith("SELECT id,title,status,created_at,updated_at FROM tasks")) {
      return {results:[...this.db.tasks.values()].map(({id,title,status,created_at,updated_at})=>({id,title,status,created_at,updated_at}))};
    }
    if (sql.startsWith("SELECT id,event,detail,created_at FROM task_events")) {
      return {results:this.db.events.filter(event=>event.task_id===v[0]).map(({id,event,detail,created_at})=>({id,event,detail,created_at}))};
    }
    return {results:[]};
  }
}

const token="autobot-test-token";
const env={AUTOBOT_API_TOKEN:token,DB:new FakeD1()};
const call=(path,{method="GET",body,authorization="Bearer   "+token}={})=>worker.fetch(
  new Request("https://staging.example"+path,{method,headers:{"content-type":"application/json",...(authorization?{authorization}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})}),env
);

test("Cloudflare Worker protects task API and persists task plan/events",async()=>{
  const health=await worker.fetch(new Request("https://staging.example/health"),env);
  assert.equal(health.status,200);
  assert.equal((await health.json()).environment,"staging");

  const unauthorized=await call("/api/v1/tasks",{authorization:"Bearer wrong"});
  assert.equal(unauthorized.status,401);

  const createdResponse=await call("/api/v1/tasks",{method:"POST",body:{title:"Integration test",prompt:"Validate the staging Worker"}});
  assert.equal(createdResponse.status,201);
  const created=await createdResponse.json();
  assert.ok(created.id);
  assert.equal(created.status,"created");

  const detail=await call("/api/v1/tasks/"+created.id);
  assert.equal(detail.status,200);
  assert.equal((await detail.json()).task.prompt,"Validate the staging Worker");

  const planned=await call("/api/v1/tasks/"+created.id+"/plan",{method:"POST",body:{}});
  assert.equal(planned.status,200);
  assert.equal((await planned.json()).status,"planned");

  const events=await call("/api/v1/tasks/"+created.id+"/events");
  const eventData=await events.json();
  assert.deepEqual(eventData.events.map(event=>event.event),["task.created","task.planned"]);

  const list=await call("/api/v1/tasks");
  assert.equal((await list.json()).tasks.length,1);
});
