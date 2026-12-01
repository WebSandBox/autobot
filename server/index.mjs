import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { AgentRuntime } from "./runtime.mjs";
import { timingSafeEqual } from "node:crypto";
import { providerFromEnvironment } from "./provider.mjs";

const runtime = new AgentRuntime();
const llmProvider = providerFromEnvironment();
const port = Number(process.env.PORT || 8787);
const dashboardHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const send = (res, status, data) => { res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" }); res.end(JSON.stringify(data)); };
function authorized(req) {
  const expected = process.env.AGENT_API_TOKEN;
  if (!expected) return false;
  const supplied = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(supplied); const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
async function body(req) {
  let raw = "";
  for await (const chunk of req) { raw += chunk; if (raw.length > 70_000) throw new Error("Request body too large."); }
  return raw ? JSON.parse(raw) : {};
}
const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const origin = req.headers.origin;
  const allowedOrigin = process.env.AGENT_ALLOWED_ORIGIN;
  if (origin && allowedOrigin && origin !== allowedOrigin) return send(res, 403, { error: "Origin not allowed" });
  if (origin && allowedOrigin) res.setHeader("access-control-allow-origin", allowedOrigin);
  res.setHeader("vary", "Origin");
  if (req.method === "OPTIONS") { res.writeHead(204, { "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "authorization,content-type" }); return res.end(); }
  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) { res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY" }); return res.end(dashboardHtml); }
  if (req.method === "GET" && url.pathname === "/api/health") return send(res, 200, { ok: true, service: "agent-autorun-runtime", authenticated: Boolean(process.env.AGENT_API_TOKEN), sandbox: process.env.AGENT_SANDBOX_ENABLED === "true" ? "configured" : "disabled", storage: process.env.AGENT_DATA_DIR ? "persistent-json" : "memory", llm: Boolean(llmProvider), version: "0.1.0" });
  if (!authorized(req)) return send(res, 401, { error: "Bearer token required or invalid" });
  try {
    if (req.method === "POST" && url.pathname === "/api/tasks") {
      const input = await body(req);
      const task = runtime.createTask(input.markdown);
      return send(res, 201, { task });
    }
    const match = url.pathname.match(/^\/api\/tasks\/([\w-]+)(?:\/(plan|run|logs|events|approvals|artifacts|orchestrate|execute-approved))?$/);
    if (!match) return send(res, 404, { error: "Not found" });
    const [, id, action] = match;
    const task = runtime.getTask(id);
    if (!task) return send(res, 404, { error: "Task not found" });
    if (req.method === "GET" && !action) return send(res, 200, { task });
    if (req.method === "GET" && action === "logs") return send(res, 200, { logs: runtime.getLogs(id) });
    if (req.method === "GET" && action === "events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
      let cursor = 0;
      const pump = () => { const entries = runtime.getLogs(id) || []; for (; cursor < entries.length; cursor++) res.write(`data: ${JSON.stringify(entries[cursor])}

`); };
      pump(); const interval = setInterval(pump, 1000); req.on("close", () => clearInterval(interval)); return;
    }
    if (req.method === "GET" && action === "artifacts") return send(res, 200, { artifacts: runtime.getArtifacts(id) });
    if (req.method === "POST" && action === "plan") return send(res, 200, runtime.plan(id));
    if (req.method === "POST" && action === "orchestrate") return send(res, 200, await runtime.orchestrate(id, llmProvider));
    if (req.method === "POST" && action === "execute-approved") {
      const input = await body(req);
      return send(res, 200, await runtime.executeApproved(id, input.approvalId, llmProvider));
    }
    if (req.method === "POST" && action === "run") {
      const input = await body(req);
      return send(res, 200, { result: await runtime.run(id, input.commandId) });
    }
    if (req.method === "POST" && action === "approvals") {
      const input = await body(req);
      if (input.approvalId) {
        const decision = runtime.decideApproval(id, input.approvalId, input.decision);
        return decision ? send(res, 200, { approval: decision }) : send(res, 404, { error: "Pending approval not found" });
      }
      return send(res, 202, { approval: runtime.requestApproval(id, input.action) });
    }
    return send(res, 405, { error: "Method not allowed" });
  } catch (error) { return send(res, 400, { error: error.message || "Invalid request" }); }
});
server.listen(port, "0.0.0.0", () => process.stdout.write(`Agent Runtime listening on :${port}
`));
