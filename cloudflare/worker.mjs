const cors = {
  "access-control-allow-origin": "https://websandbox.github.io",
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers": "authorization,content-type",
  "vary": "Origin"
};
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json; charset=utf-8", ...cors }
});
const now = () => new Date().toISOString();
let jwksPromise;
const decodePart = (value) => JSON.parse(atob(value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=")));
async function verifyGitHubOidc(request) {
  try {
    const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const parts = token.split(".");
    if (parts.length !== 3) return false;
    const header = decodePart(parts[0]), claims = decodePart(parts[1]);
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const timestamp = Date.now() / 1000;
    if (header.alg !== "RS256" || !header.kid ||
      claims.iss !== "https://token.actions.githubusercontent.com" ||
      !audiences.includes("websandbox-autobot-staging") ||
      claims.repository !== "WebSandBox/autobot" ||
      claims.ref !== "refs/heads/main" ||
      claims.workflow_ref !== "WebSandBox/autobot/.github/workflows/autobot-staging-runner.yml@refs/heads/main" ||
      !["schedule", "workflow_dispatch"].includes(claims.event_name) ||
      !claims.exp || claims.exp < timestamp || claims.nbf > timestamp + 30) return false;
    if (!jwksPromise) jwksPromise = fetch("https://token.actions.githubusercontent.com/.well-known/jwks")
      .then(response => { if (!response.ok) throw new Error("GitHub OIDC keys unavailable"); return response.json(); })
      .catch(error => { jwksPromise = null; throw error; });
    const keyData = (await jwksPromise).keys.find(key => key.kid === header.kid);
    if (!keyData) return false;
    const key = await crypto.subtle.importKey("jwk", keyData, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const signature = Uint8Array.from(atob(parts[2].replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(parts[2].length / 4) * 4, "=")), char => char.charCodeAt(0));
    return crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, new TextEncoder().encode(parts[0] + "." + parts[1]));
  } catch { return false; }
}
function authorized(request, expected) {
  const supplied = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!expected || supplied.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < supplied.length; i++) diff |= supplied.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
async function readJson(request) {
  const body = await request.text();
  if (new TextEncoder().encode(body).byteLength > 32768) throw new Error("payload_too_large");
  try { return JSON.parse(body); } catch { throw new Error("invalid_json"); }
}
async function addEvent(db, taskId, event, detail = "") {
  await db.prepare("INSERT INTO task_events(task_id,event,detail,created_at) VALUES(?,?,?,?)")
    .bind(taskId, event, detail, now()).run();
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (url.pathname === "/health" && request.method === "GET") {
      return json({ ok: true, service: "websandbox-autobot-staging", environment: "staging",
        database: !!env.DB, authConfigured: !!env.AUTOBOT_API_TOKEN,
        runnerAuth: "github-oidc", time: now() });
    }
    const runnerRoute = url.pathname.startsWith("/internal/runner/");
    if (runnerRoute ? !(await verifyGitHubOidc(request)) : !authorized(request, env.AUTOBOT_API_TOKEN)) {
      return json({ error: "unauthorized" }, 401);
    }
    const db = env.DB;
    try {
      if (url.pathname === "/api/v1/tasks" && request.method === "GET") {
        const result = await db.prepare("SELECT id,title,status,created_at,updated_at FROM tasks ORDER BY created_at DESC LIMIT 100").all();
        return json({ tasks: result.results || [] });
      }
      if (url.pathname === "/api/v1/tasks" && request.method === "POST") {
        const data = await readJson(request);
        const prompt = String(data.prompt || "").trim();
        if (!prompt || prompt.length > 12000) return json({ error: "invalid_prompt" }, 400);
        const id = crypto.randomUUID(), timestamp = now();
        const title = String(data.title || prompt.slice(0, 80)).slice(0, 120);
        await db.prepare("INSERT INTO tasks(id,title,prompt,status,created_at,updated_at) VALUES(?,?,?,'created',?,?)")
          .bind(id, title, prompt, timestamp, timestamp).run();
        await addEvent(db, id, "task.created", "Created from dashboard");
        return json({ id, title, status: "created", created_at: timestamp }, 201);
      }
      const match = url.pathname.match(/^\/api\/v1\/tasks\/([0-9a-f-]+)(?:\/(plan|run|events))?$/i);
      if (match && request.method === "GET" && (!match[2] || match[2] === "events")) {
        if (match[2] === "events") {
          const result = await db.prepare("SELECT id,event,detail,created_at FROM task_events WHERE task_id=? ORDER BY id LIMIT 500").bind(match[1]).all();
          return json({ events: result.results || [] });
        }
        const task = await db.prepare("SELECT * FROM tasks WHERE id=?").bind(match[1]).first();
        return task ? json({ task }) : json({ error: "not_found" }, 404);
      }
      if (match && request.method === "POST" && match[2] === "plan") {
        const task = await db.prepare("SELECT id FROM tasks WHERE id=?").bind(match[1]).first();
        if (!task) return json({ error: "not_found" }, 404);
        const plan = "Validation-only staging plan: run the repository's fixed npm checks. The prompt is not executed as shell input. No production deploy, repository write, or merge.";
        await db.prepare("UPDATE tasks SET plan=?,status='planned',updated_at=? WHERE id=?").bind(plan, now(), match[1]).run();
        await addEvent(db, match[1], "task.planned", "Fixed validation plan; no code executed");
        return json({ id: match[1], status: "planned", plan });
      }
      if (match && request.method === "POST" && match[2] === "run") {
        const task = await db.prepare("SELECT status FROM tasks WHERE id=?").bind(match[1]).first();
        if (!task) return json({ error: "not_found" }, 404);
        if (!["planned", "created", "failed"].includes(task.status)) return json({ error: "invalid_state", status: task.status }, 409);
        await db.prepare("UPDATE tasks SET status='queued',updated_at=? WHERE id=?").bind(now(), match[1]).run();
        await addEvent(db, match[1], "task.queued", "Waiting for isolated GitHub Actions validation runner");
        return json({ id: match[1], status: "queued" });
      }
      if (url.pathname === "/internal/runner/claim" && request.method === "POST") {
        const runnerId = String(request.headers.get("x-runner-id") || "github-actions").slice(0, 100);
        const timestamp = now();
        const stale = await db.prepare("UPDATE tasks SET status='queued',updated_at=? WHERE status='running' AND julianday(updated_at) < julianday(?,'-15 minutes') RETURNING id")
          .bind(timestamp, timestamp).all();
        for (const item of stale.results || []) await addEvent(db, item.id, "task.requeued", "Runner lease expired; task returned to queue");
        const job = await db.prepare("UPDATE tasks SET status='running',updated_at=? WHERE id=(SELECT id FROM tasks WHERE status='queued' ORDER BY created_at LIMIT 1) AND status='queued' RETURNING id,title,prompt,plan")
          .bind(timestamp).first();
        await db.prepare("INSERT INTO runner_heartbeats(runner_id,last_seen_at,metadata) VALUES(?,?,?) ON CONFLICT(runner_id) DO UPDATE SET last_seen_at=excluded.last_seen_at,metadata=excluded.metadata")
          .bind(runnerId, timestamp, '{"source":"github-actions"}').run();
        if (!job) return json({ job: null });
        await addEvent(db, job.id, "runner.claimed", runnerId);
        return json({ job });
      }
      if (url.pathname === "/internal/runner/complete" && request.method === "POST") {
        const data = await readJson(request), id = String(data.id || "");
        const status = data.status === "succeeded" ? "succeeded" : "failed";
        const output = String(data.output || "").slice(0, 20000);
        const error = String(data.error || "").slice(0, 4000);
        const task = await db.prepare("SELECT id FROM tasks WHERE id=?").bind(id).first();
        if (!task) return json({ error: "not_found" }, 404);
        await db.prepare("UPDATE tasks SET status=?,output=?,error=?,updated_at=? WHERE id=?").bind(status, output, error, now(), id).run();
        await addEvent(db, id, "runner.completed", JSON.stringify({ status, error: error.slice(0, 500) }));
        return json({ id, status });
      }
      return json({ error: "not_found" }, 404);
    } catch (error) {
      return json({ error: "internal_error", message: String(error?.message || error) }, 500);
    }
  }
};