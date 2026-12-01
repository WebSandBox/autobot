import { createServer } from "node:http";
import { AgentRuntime } from "./runtime.mjs";\nimport { timingSafeEqual } from "node:crypto";

const runtime = new AgentRuntime();
const port = Number(process.env.PORT || 8787);
const send = (res, status, data) => { res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" }); res.end(JSON.stringify(data)); };\nfunction authorized(req) {\n  const expected = process.env.AGENT_API_TOKEN;\n  if (!expected) return false;\n  const supplied = (req.headers.authorization || "").replace(/^Bearer\\s+/i, "");\n  const a = Buffer.from(supplied); const b = Buffer.from(expected);\n  return a.length === b.length && timingSafeEqual(a, b);\n}
async function body(req) {
  let raw = "";
  for await (const chunk of req) { raw += chunk; if (raw.length > 70_000) throw new Error("Request body too large."); }
  return raw ? JSON.parse(raw) : {};
}
const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const origin = req.headers.origin;\n  const allowedOrigin = process.env.AGENT_ALLOWED_ORIGIN;\n  if (origin && allowedOrigin && origin !== allowedOrigin) return send(res, 403, { error: "Origin not allowed" });\n  if (origin && allowedOrigin) res.setHeader("access-control-allow-origin", allowedOrigin);\n  res.setHeader("vary", "Origin");\n  if (req.method === "OPTIONS") { res.writeHead(204, { "access-control-allow-methods": "GET,POST,OPTIONS", "access-control-allow-headers": "authorization,content-type" }); return res.end(); }
  if (req.method === "GET" && url.pathname === "/api/health") return send(res, 200, { ok: true, service: "agent-autorun-runtime", authenticated: Boolean(process.env.AGENT_API_TOKEN), sandbox: process.env.AGENT_SANDBOX_ENABLED === "true" ? "configured" : "disabled", version: "0.1.0" });\n  if (!authorized(req)) return send(res, 401, { error: "Bearer token required or invalid" });
  try {
    if (req.method === "POST" && url.pathname === "/api/tasks") {
      const input = await body(req);
      const task = runtime.createTask(input.markdown);
      return send(res, 201, { task });
    }
    const match = url.pathname.match(/^\/api\/tasks\/([\w-]+)(?:\/(plan|run|logs|events|approvals|artifacts))?$/);
    if (!match) return send(res, 404, { error: "Not found" });
    const [, id, action] = match;
    const task = runtime.getTask(id);
    if (!task) return send(res, 404, { error: "Task not found" });
    if (req.method === "GET" && !action) return send(res, 200, { task });
    if (req.method === "GET" && action === "logs") return send(res, 200, { logs: runtime.getLogs(id) });\n    if (req.method === "GET" && action === "events") {\n      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });\n      let cursor = 0;\n      const pump = () => { const entries = runtime.getLogs(id) || []; for (; cursor < entries.length; cursor++) res.write(`data: ${JSON.stringify(entries[cursor])}\\n\\n`); };\n      pump(); const interval = setInterval(pump, 1000); req.on("close", () => clearInterval(interval)); return;\n    }
    if (req.method === "GET" && action === "artifacts") return send(res, 200, { artifacts: runtime.getArtifacts(id) });
    if (req.method === "POST" && action === "plan") return send(res, 200, runtime.plan(id));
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
server.listen(port, "0.0.0.0", () => process.stdout.write(`Agent Runtime listening on :${port}\n`));
