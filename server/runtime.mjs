import { randomUUID, createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { JsonTaskStore } from "./store.mjs";
import { IsolatedRepositoryWorkspace } from "./workspace.mjs";

export const COMMANDS = Object.freeze({
  "node-version": { label: "Node.js version", argv: ["node", "--version"], risk: "read" },
  "npm-version": { label: "npm version", argv: ["npm", "--version"], risk: "read" },
  "git-version": { label: "Git version", argv: ["git", "--version"], risk: "read" },
  "workspace-list": { label: "List sandbox workspace", argv: ["find", "/workspace", "-maxdepth", "2", "-type", "f"], risk: "read" }
});
const DENIED = /\b(rm|del|format|mkfs|shutdown|reboot|sudo|su|chmod|chown|curl|wget|nc|netcat|ssh|scp|git\s+push|npm\s+publish|wrangler\s+deploy)\b/i;

export function parseTaskMarkdown(source) {
  if (typeof source !== "string" || source.length > 64000) throw new Error("Markdown must be a string up to 64 KB.");
  const normalized = source.replace(/\r\n/g, "\n");
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!match) throw new Error("YAML frontmatter is required.");
  const meta = {};
  for (const line of match[1].split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const item = line.match(/^([a-z][a-z0-9_-]*):\s*(.*?)\s*$/i);
    if (!item && /^\s+-\s+/.test(line)) continue;
    if (!item) throw new Error("Unsupported frontmatter syntax.");
    const [, key, raw] = item;
    if (Object.hasOwn(meta, key)) throw new Error("Duplicate frontmatter key: " + key);
    if (raw.startsWith("[") || raw.startsWith("{") || raw.includes("&") || raw.includes("*")) throw new Error("Complex YAML values are not supported.");
    meta[key] = raw.replace(/^["']|["']$/g, "");
  }
  const title = meta.title || "Untitled task";
  if (title.length > 160) throw new Error("Task title is too long.");
  const agent = meta.agent || "planner";
  if (!["planner", "coder", "reviewer"].includes(agent)) throw new Error("Unknown agent.");
  const mode = meta.mode || "plan";
  if (!["plan", "manual", "autorun"].includes(mode)) throw new Error("Unknown execution mode.");
  const body = normalized.slice(match[0].length);
  const steps = [...body.matchAll(/^\s*[-*]\s+\[ \]\s+(.+)$/gm)].map(x => x[1].trim()).slice(0, 30);
  return { title, agent, mode, body, steps, repository: meta.repository || "", ref: meta.ref || "main", raw: normalized };
}

export function classifyCommand(commandId) {
  if (typeof commandId !== "string" || DENIED.test(commandId)) return { allowed: false, reason: "Command is not permitted." };
  const command = COMMANDS[commandId];
  return command ? { allowed: true, command } : { allowed: false, reason: "Command is not in the fixed command catalog." };
}

export class AgentRuntime {
  constructor({ runner = runInDocker, now = () => new Date().toISOString(), store = process.env.AGENT_DATA_DIR ? new JsonTaskStore(process.env.AGENT_DATA_DIR) : null, workspace = new IsolatedRepositoryWorkspace() } = {}) {
    this.store = store;
    this.tasks = new Map(store ? store.load() : []);
    this.runner = runner;
    this.workspace = workspace;
    this.now = now;
  }
  persist() {
    if (this.store) this.store.save([...this.tasks.entries()]);
  }
  log(task, level, agent, message, extra = {}) {
    const entry = { id: randomUUID(), at: this.now(), level, agent, message, ...extra };
    task.logs.push(entry); this.persist(); return entry;
  }
  createTask(markdown) {
    const spec = parseTaskMarkdown(markdown);
    const task = { id: randomUUID(), spec, status: "queued", createdAt: this.now(), logs: [], approvals: [], artifacts: [] };
    this.tasks.set(task.id, task);
    this.log(task, "info", "system", "Task accepted: " + spec.title);
    this.log(task, "info", spec.agent, "Assigned to " + spec.agent + "; " + spec.steps.length + " checklist item(s) detected.");
    return this.publicTask(task);
  }
  publicTask(task) {
    return { id: task.id, title: task.spec.title, agent: task.spec.agent, mode: task.spec.mode, status: task.status, createdAt: task.createdAt, steps: task.spec.steps, approvals: task.approvals, artifacts: task.artifacts };
  }
  getTask(id) { const task = this.tasks.get(id); return task ? this.publicTask(task) : null; }
  getLogs(id) { return this.tasks.get(id)?.logs ?? null; }
  plan(id) {
    const task = this.tasks.get(id); if (!task) return null;
    const plan = task.spec.steps.map((description, index) => ({ id: index + 1, description, agent: task.spec.agent, status: "planned" }));
    task.status = "planned";
    this.log(task, "ok", "planner", "Plan generated with " + plan.length + " step(s); no command executed.");
    return { task: this.publicTask(task), plan };
  }
  requestApproval(id, action) {
    const task = this.tasks.get(id); if (!task) return null;
    const request = { id: randomUUID(), action: String(action || "unspecified").slice(0, 120), status: "pending", createdAt: this.now() };
    task.approvals.push(request); task.status = "waiting_approval";
    this.log(task, "warn", "approval-gate", "Approval required: " + request.action, { approvalId: request.id });
    return request;
  }
  decideApproval(id, approvalId, decision) {
    const task = this.tasks.get(id); const request = task?.approvals.find(x => x.id === approvalId);
    if (!request || request.status !== "pending") return null;
    if (!["approved", "rejected"].includes(decision)) throw new Error("Decision must be approved or rejected.");
    request.status = decision; request.decidedAt = this.now();
    this.log(task, decision === "approved" ? "ok" : "warn", "approval-gate", "Approval " + decision + ": " + request.action);
    return request;
  }
  async run(id, commandId) {
    const task = this.tasks.get(id); if (!task) return null;
    const result = classifyCommand(commandId);
    if (!result.allowed) {
      this.log(task, "error", "command-runner", result.reason, { commandId, exitCode: 126 });
      task.status = "blocked"; return { status: task.status, ...result };
    }
    if (task.spec.mode === "plan") {
      this.log(task, "info", "command-runner", "Plan-only mode: execution skipped.", { commandId });
      return { status: task.status, skipped: true, reason: "plan-only mode" };
    }
    if (task.spec.mode === "manual" && !task.approvals.some(x => x.status === "approved" && x.action === "command:" + commandId)) {
      this.requestApproval(id, "command:" + commandId); return { status: task.status, waitingApproval: true };
    }
    task.status = "running"; this.log(task, "info", "command-runner", "Starting " + result.command.label, { commandId });
    try {
      const output = await this.runner(result.command.argv, { timeoutMs: 10000 });
      this.log(task, "ok", "command-runner", output.stdout.trim() || "Command completed.", { commandId, exitCode: 0, durationMs: output.durationMs });
      task.status = "completed";
      const report = "# Run report\n\n- Command: " + commandId + "\n- Exit code: 0\n- Duration: " + output.durationMs + " ms\n\n~~~text\n" + output.stdout.slice(0, 12000) + "\n~~~\n";
      task.artifacts.push({ name: "run-report.md", mediaType: "text/markdown", content: report });
      this.persist();
      return { status: task.status, exitCode: 0, durationMs: output.durationMs };
    } catch (error) {
      this.log(task, "error", "command-runner", error.message, { commandId, exitCode: error.exitCode ?? 1 });
      task.status = "failed"; return { status: task.status, exitCode: error.exitCode ?? 1, error: error.message };
    }
  }
  async orchestrate(id, provider) {
    const task = this.tasks.get(id);
    if (!task) return null;
    if (!provider) throw new Error("LLM provider is not configured. Set AGENT_LLM_API_KEY and AGENT_LLM_MODEL on the server.");
    if (["planning", "coding", "reviewing"].includes(task.status)) throw new Error("Task orchestration is already running.");
    const context = { title: task.spec.title, markdown: task.spec.raw.slice(0, 24000), requestedAgent: task.spec.agent };
    try {
      task.status = "planning";
      this.log(task, "info", "planner", "Planner agent started.");
      const plan = await provider.complete({
        role: "planner",
        instruction: "You are the Planner. Convert the task into a safe, bounded implementation plan. Return JSON: {plan:[{step:string, files:string[], acceptance:string[], risk:'low'|'medium'|'high'}]}. Maximum 20 steps. Do not propose deployments, secrets access or destructive actions.",
        context
      });
      if (!Array.isArray(plan.plan) || plan.plan.length > 20) throw new Error("Planner returned an invalid plan.");
      this.log(task, "ok", "planner", "Planner produced " + plan.plan.length + " step(s).");
      task.status = "coding";
      this.log(task, "info", "coder", "Coder agent started with Planner handoff.");
      const proposal = await provider.complete({
        role: "coder",
        instruction: "You are the Coder. Propose a patch only; never claim files were changed. Return JSON: {summary:string, files:[{path:string, unifiedDiff:string, rationale:string}], tests:string[]}. Maximum 20 files. Use repository-relative paths. Do not include secrets, binaries, lockfile-wide churn or deployment changes.",
        context: { ...context, approvedPlan: plan.plan }
      });
      if (!Array.isArray(proposal.files) || proposal.files.length > 20) throw new Error("Coder returned an invalid file proposal.");
      for (const file of proposal.files) {
        if (!file || typeof file.path !== "string" || file.path.startsWith("/") || file.path.includes("\\") || file.path.split("/").includes("..") || file.path.split("/").some(part => part === ".git" || part.startsWith(".env"))) throw new Error("Coder proposed an unsafe repository path.");
        if (typeof file.unifiedDiff !== "string" || file.unifiedDiff.length > 64000) throw new Error("Coder proposed an invalid or oversized diff.");
      }
      this.log(task, "ok", "coder", "Coder produced " + proposal.files.length + " proposed file change(s). No files have been written.");
      task.status = "reviewing";
      this.log(task, "info", "reviewer", "Reviewer agent started with proposed diff.");
      const review = await provider.complete({
        role: "reviewer",
        instruction: "You are an independent Reviewer. Inspect the plan and proposed diff for correctness, security, scope and test coverage. Return JSON: {verdict:'approve'|'changes_requested', findings:[{severity:'low'|'medium'|'high'|'critical', file:string, finding:string}], testPlan:string[]}. This is a recommendation only; a human must approve any mutation.",
        context: { ...context, plan: plan.plan, proposal }
      });
      if (!["approve", "changes_requested"].includes(review.verdict) || !Array.isArray(review.findings) || !Array.isArray(review.testPlan)) throw new Error("Reviewer returned an invalid review.");
      const diff = proposal.files.map(file => file.unifiedDiff).join("\n");
      const patchDigest = createHash("sha256").update(diff).digest("hex");
      task.artifacts.push(
        { name: "plan.md", mediaType: "text/markdown", content: "# Planner output\n\n" + plan.plan.map((step, index) => (index + 1) + ". " + step.step + "\n   - Risk: " + step.risk + "\n   - Acceptance: " + (step.acceptance || []).join("; ")).join("\n") },
        { name: "patch.diff", mediaType: "text/x-diff", digest: patchDigest, content: diff },
        { name: "review.md", mediaType: "text/markdown", content: "# Reviewer report\n\nVerdict: " + review.verdict + "\n\n" + review.findings.map(item => "- [" + item.severity + "] " + item.file + ": " + item.finding).join("\n") + "\n\n## Suggested tests\n\n" + review.testPlan.map(item => "- " + item).join("\n") }
      );
      this.log(task, review.verdict === "approve" ? "ok" : "warn", "reviewer", "Reviewer verdict: " + review.verdict + ". Human approval is still required.");
      const approval = this.requestApproval(id, "apply-patch:" + patchDigest);
      return { task: this.publicTask(task), plan: plan.plan, proposal, review, approval, patchDigest, applied: false };
    } catch (error) {
      task.status = "failed";
      this.log(task, "error", "orchestrator", error.message);
      throw error;
    }
  }

  async executeApproved(id, approvalId, provider) {
    const task = this.tasks.get(id);
    if (!task) return null;
    const approval = task.approvals.find(item => item.id === approvalId);
    if (!approval || approval.status !== "approved") throw new Error("An approved patch approval is required.");
    const artifact = task.artifacts.find(item => item.name === "patch.diff");
    if (!artifact || !artifact.digest || approval.action !== "apply-patch:" + artifact.digest) throw new Error("Approval does not match the current patch digest.");
    if (!task.spec.repository) throw new Error("Add repository: owner/name to the task frontmatter.");
    if (!this.workspace) throw new Error("Isolated repository workspace is not configured.");
    task.status = "executing_patch";
    this.log(task, "warn", "workspace", "Approved patch execution started in isolated Docker workspace.", { patchDigest: artifact.digest });
    try {
      const result = await this.workspace.applyAndTest({
        repository: task.spec.repository,
        ref: task.spec.ref || "main",
        patch: artifact.content,
        taskId: id
      });
      const actualDiff = result.diff || "";
      const diffDigest = createHash("sha256").update(actualDiff).digest("hex");
      task.artifacts.push(
        { name: "post-execution.diff", mediaType: "text/x-diff", digest: diffDigest, content: actualDiff },
        { name: "sandbox-test-report.md", mediaType: "text/markdown", content: "# Isolated workspace test report\n\n- Repository: " + result.repository + "\n- Ref: " + result.ref + "\n- Applied: " + result.applied + "\n- Test exit code: " + result.testExitCode + "\n\n~~~text\n" + result.testOutput + "\n~~~\n" }
      );
      this.log(task, result.testExitCode === 0 ? "ok" : "error", "workspace", "Patch applied; isolated test exit code " + result.testExitCode + ".", { testExitCode: result.testExitCode, diffDigest });
      let review = null;
      if (provider && actualDiff) {
        task.status = "reviewing";
        review = await provider.complete({
          role: "reviewer",
          instruction: "Review the actual post-execution repository diff and test output. Return JSON {verdict:'approve'|'changes_requested',findings:[{severity:'low'|'medium'|'high'|'critical',file:string,finding:string}],testPlan:string[]}. This is a post-execution audit, not permission to deploy or push.",
          context: { repository: result.repository, ref: result.ref, diff: actualDiff.slice(0, 64000), testExitCode: result.testExitCode, testOutput: result.testOutput.slice(0, 12000) }
        });
        task.artifacts.push({ name: "post-execution-review.md", mediaType: "text/markdown", content: "# Post-execution Reviewer report\n\nVerdict: " + review.verdict + "\n\n" + (review.findings || []).map(item => "- [" + item.severity + "] " + item.file + ": " + item.finding).join("\n") });
        this.log(task, review.verdict === "approve" ? "ok" : "warn", "reviewer", "Post-execution review: " + review.verdict + ".");
      }
      approval.status = "executed";\n      approval.executedAt = this.now();\n      task.status = result.testExitCode === 0 && (!review || review.verdict === "approve") ? "reviewed" : "changes_requested";
      this.persist();
      return { task: this.publicTask(task), result, review, applied: true, pushed: false, deployed: false };
    } catch (error) {
      task.status = "failed";
      this.log(task, "error", "workspace", error.message);
      this.persist();
      throw error;
    }
  }
\n  getArtifacts(id) { return this.tasks.get(id)?.artifacts ?? null; }
}

function runInDocker(argv, { timeoutMs }) {
  return new Promise((resolve, reject) => {
    if (process.env.AGENT_SANDBOX_ENABLED !== "true") return reject(new Error("Isolated Docker runner is disabled. Configure AGENT_SANDBOX_ENABLED=true only on a host with Docker."));
    const image = process.env.AGENT_SANDBOX_IMAGE || "node:22-alpine";
    const args = ["run", "--rm", "--network=none", "--read-only", "--memory=256m", "--cpus=0.5", "--pids-limit=64", "--cap-drop=ALL", "--security-opt=no-new-privileges", "--user=10001:10001", "--tmpfs", "/tmp:rw,noexec,nosuid,size=32m", image, ...argv];
    const started = Date.now();
    const child = spawn("docker", args, { shell: false, stdio: ["ignore", "pipe", "pipe"], env: { PATH: process.env.PATH || "/usr/bin:/bin" } });
    let stdout = "", stderr = "", settled = false;
    const finish = error => { if (settled) return; settled = true; clearTimeout(timer); error ? reject(error) : resolve({ stdout, stderr, durationMs: Date.now() - started }); };
    const timer = setTimeout(() => { child.kill("SIGKILL"); finish(new Error("Sandbox command timed out.")); }, timeoutMs);
    child.stdout.on("data", chunk => { stdout = (stdout + chunk).slice(-16000); });
    child.stderr.on("data", chunk => { stderr = (stderr + chunk).slice(-8000); });
    child.on("error", error => finish(new Error("Sandbox unavailable: " + error.message)));
    child.on("close", code => code === 0 ? finish() : finish(Object.assign(new Error(stderr.trim() || "Sandbox exited with code " + code), { exitCode: code })));
  });
}
