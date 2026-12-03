const MAX_SOURCE_CHARS = 16_384;
const MAX_STEPS = 12;
const MAX_PLAN_BYTES = 32_768;
const MAX_DEPTH = 8;
const MAX_STRING = 4_096;
const SAFE_ID = /^[a-z][a-z0-9_-]{0,47}$/;
const SAFE_REF = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/;
const SAFE_BRANCH = /^(?![-./])(?!.*\.\.)(?!.*\.\/)(?!.*\/\.\.)[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/;
const ALLOWED_TOOLS = new Set([
  "repository.inspect",
  "repository.list_tree",
  "repository.read_file",
  "plan.summarize"
]);
const ALLOWED_ACTIONS = new Set([
  "create_branch",
  "write_files",
  "open_pull_request",
  "open_merge_request"
]);
const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function failure(code, message, path = "$") {
  return { ok: false, error: { code, message, path } };
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function validateJsonValue(value, path = "$", depth = 0) {
  if (depth > MAX_DEPTH) return { ok: false, path, message: "Maximum JSON nesting depth exceeded" };
  if (value === null || typeof value === "boolean") return { ok: true };
  if (typeof value === "number") return Number.isFinite(value) ? { ok: true } : { ok: false, path, message: "Non-finite numbers are not allowed" };
  if (typeof value === "string") return value.length <= MAX_STRING ? { ok: true } : { ok: false, path, message: "String exceeds 4,096 characters" };
  if (Array.isArray(value)) {
    if (value.length > 64) return { ok: false, path, message: "Array exceeds 64 items" };
    for (let i = 0; i < value.length; i++) {
      const result = validateJsonValue(value[i], path + "[" + i + "]", depth + 1);
      if (!result.ok) return result;
    }
    return { ok: true };
  }
  if (!isRecord(value)) return { ok: false, path, message: "Only plain JSON objects are allowed" };
  const entries = Object.entries(value);
  if (entries.length > 32) return { ok: false, path, message: "Object exceeds 32 properties" };
  for (const [key, child] of entries) {
    if (FORBIDDEN_KEYS.has(key)) return { ok: false, path: path + "." + key, message: "Prototype-related keys are forbidden" };
    const result = validateJsonValue(child, path + "." + key, depth + 1);
    if (!result.ok) return result;
  }
  return { ok: true };
}

function safeRef(value) {
  return typeof value === "string" && SAFE_REF.test(value) &&
    !value.includes("..") && !value.includes("//") && !value.includes("@{") &&
    !value.endsWith("/") && !value.endsWith(".") && !value.endsWith(".lock");
}

function safePath(value) {
  return typeof value === "string" && value.length > 0 && value.length <= 240 &&
    !value.startsWith("/") && !value.includes("\\") && !Array.from(value).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) &&
    value.split("/").every(part => part && part !== "." && part !== "..");
}

function validateStep(step, index) {
  const path = "$.steps[" + index + "]";
  if (!isRecord(step)) return { error: { code: "AUTOBOT_CODE_1002", message: "Each step must be an object", path } };
  const allowed = new Set(["id", "tool", "input", "depends_on"]);
  for (const key of Object.keys(step)) if (!allowed.has(key)) return { error: { code: "AUTOBOT_CODE_1002", message: "Unknown step property: " + key, path: path + "." + key } };
  if (typeof step.id !== "string" || !SAFE_ID.test(step.id)) return { error: { code: "AUTOBOT_CODE_1002", message: "Step id must match " + SAFE_ID, path: path + ".id" } };
  if (!ALLOWED_TOOLS.has(step.tool)) return { error: { code: "AUTOBOT_CODE_1003", message: "Tool is not in the read-only allowlist", path: path + ".tool" } };
  if (!isRecord(step.input)) return { error: { code: "AUTOBOT_CODE_1002", message: "Step input must be a JSON object", path: path + ".input" } };
  const safe = validateJsonValue(step.input, path + ".input");
  if (!safe.ok) return { error: { code: "AUTOBOT_CODE_1002", message: safe.message, path: safe.path } };
  if (step.depends_on !== undefined && (!Array.isArray(step.depends_on) || step.depends_on.length > MAX_STEPS || step.depends_on.some(x => typeof x !== "string" || !SAFE_ID.test(x)))) {
    return { error: { code: "AUTOBOT_CODE_1002", message: "depends_on must be an array of valid step ids", path: path + ".depends_on" } };
  }
  const input = step.input;
  const inputKeys = {
    "repository.inspect": ["repository_id"],
    "repository.list_tree": ["repository_id", "ref", "path"],
    "repository.read_file": ["repository_id", "ref", "path"],
    "plan.summarize": ["text"]
  }[step.tool];
  for (const key of Object.keys(input)) {
    if (!inputKeys.includes(key)) return { error: { code: "AUTOBOT_CODE_1002", message: "Unknown tool input property: " + key, path: path + ".input." + key } };
  }
  if (step.tool === "repository.inspect" && (typeof input.repository_id !== "string" || !input.repository_id || input.repository_id.length > 128)) {
    return { error: { code: "AUTOBOT_CODE_1002", message: "repository.inspect requires repository_id", path: path + ".input.repository_id" } };
  }
  if (step.tool === "repository.list_tree") {
    if (typeof input.repository_id !== "string" || !input.repository_id || input.repository_id.length > 128 ||
        !safeRef(input.ref) ||
        (input.path !== undefined && !safePath(input.path))) {
      return { error: { code: "AUTOBOT_CODE_1002", message: "repository.list_tree requires repository_id, a safe ref, and an optional safe relative path", path: path + ".input" } };
    }
  }
  if (step.tool === "repository.read_file") {
    if (typeof input.repository_id !== "string" || !input.repository_id || input.repository_id.length > 128 ||
        !safeRef(input.ref) || !safePath(input.path)) {
      return { error: { code: "AUTOBOT_CODE_1002", message: "repository.read_file requires repository_id, a safe ref, and a safe relative path", path: path + ".input" } };
    }
  }
  if (step.tool === "plan.summarize" && (typeof input.text !== "string" || !input.text.trim() || input.text.length > 5000)) {
    return { error: { code: "AUTOBOT_CODE_1002", message: "plan.summarize requires text up to 5,000 characters", path: path + ".input.text" } };
  }
  return { step: { id: step.id, tool: step.tool, input: step.input, depends_on: step.depends_on || [] } };
}

function validateIntent(intent) {
  if (intent === undefined) return { intent: null };
  if (!isRecord(intent)) return { error: { code: "AUTOBOT_CODE_1002", message: "intent must be an object", path: "$.intent" } };
  const allowed = new Set(["repository_id", "action", "summary", "target_branch", "title", "files"]);
  for (const key of Object.keys(intent)) if (!allowed.has(key)) return { error: { code: "AUTOBOT_CODE_1002", message: "Unknown intent property: " + key, path: "$.intent." + key } };
  if (typeof intent.repository_id !== "string" || !intent.repository_id || intent.repository_id.length > 128) return { error: { code: "AUTOBOT_CODE_1002", message: "intent.repository_id is required", path: "$.intent.repository_id" } };
  if (!ALLOWED_ACTIONS.has(intent.action)) return { error: { code: "AUTOBOT_CODE_1003", message: "Intent action is not supported", path: "$.intent.action" } };
  if (typeof intent.summary !== "string" || !intent.summary.trim() || intent.summary.length > 1000) return { error: { code: "AUTOBOT_CODE_1002", message: "intent.summary is required (maximum 1,000 characters)", path: "$.intent.summary" } };
  if (typeof intent.target_branch !== "string" || !SAFE_BRANCH.test(intent.target_branch)) return { error: { code: "AUTOBOT_CODE_1002", message: "A safe non-default target_branch is required", path: "$.intent.target_branch" } };
  if (intent.title !== undefined && (typeof intent.title !== "string" || !intent.title.trim() || intent.title.length > 200)) return { error: { code: "AUTOBOT_CODE_1002", message: "title must be 1–200 characters", path: "$.intent.title" } };
  if (intent.action !== "write_files" && intent.files !== undefined) return { error: { code: "AUTOBOT_CODE_1002", message: "files is only valid for a write_files intent", path: "$.intent.files" } };
  if (intent.action !== "open_pull_request" && intent.action !== "open_merge_request" && intent.title !== undefined) return { error: { code: "AUTOBOT_CODE_1002", message: "title is only valid for a PR/MR intent", path: "$.intent.title" } };
  if (intent.action === "write_files") {
    if (!Array.isArray(intent.files) || intent.files.length < 1 || intent.files.length > 20) return { error: { code: "AUTOBOT_CODE_1002", message: "write_files intent requires 1–20 files", path: "$.intent.files" } };
    const paths = new Set();
    for (let i = 0; i < intent.files.length; i++) {
      const file = intent.files[i];
      if (!isRecord(file) || Object.keys(file).some(key => !["path", "content"].includes(key)) ||
          !safePath(file.path) || typeof file.content !== "string" || file.content.length > 8192) {
        return { error: { code: "AUTOBOT_CODE_1002", message: "Each proposed file needs a safe relative path and content up to 8,192 characters", path: "$.intent.files[" + i + "]" } };
      }
      if (paths.has(file.path)) return { error: { code: "AUTOBOT_CODE_1002", message: "Proposed file paths must be unique", path: "$.intent.files[" + i + "].path" } };
      paths.add(file.path);
    }
  }
  if (intent.action === "open_pull_request" || intent.action === "open_merge_request") {
    if (typeof intent.title !== "string" || !intent.title.trim() || intent.title.length > 200) return { error: { code: "AUTOBOT_CODE_1002", message: "PR/MR intent requires a title of 1–200 characters", path: "$.intent.title" } };
  }
  return { intent };
}

function hasCycle(steps) {
  const byId = new Map(steps.map(step => [step.id, step]));
  const visiting = new Set(), visited = new Set();
  function visit(id) {
    if (visiting.has(id)) return true;
    if (visited.has(id)) return false;
    visiting.add(id);
    for (const dependency of byId.get(id).depends_on) if (visit(dependency)) return true;
    visiting.delete(id); visited.add(id);
    return false;
  }
  for (const step of steps) if (visit(step.id)) return true;
  return false;
}

export function compileCallscriptPlan(source) {
  if (typeof source !== "string" || !source.trim()) return failure("AUTOBOT_CODE_1001", "Callscript source must be a non-empty JSON string");
  if (source.length > MAX_SOURCE_CHARS) return failure("AUTOBOT_CODE_1004", "Callscript source exceeds 16 KiB");
  let parsed;
  try { parsed = JSON.parse(source); }
  catch { return failure("AUTOBOT_CODE_1001", "Callscript input must be valid JSON; executable JavaScript is not accepted"); }
  if (!isRecord(parsed)) return failure("AUTOBOT_CODE_1002", "Plan root must be a JSON object");
  const rootKeys = new Set(["version", "steps", "intent", "output"]);
  for (const key of Object.keys(parsed)) if (!rootKeys.has(key)) return failure("AUTOBOT_CODE_1002", "Unknown plan property: " + key, "$." + key);
  if (parsed.version !== 1) return failure("AUTOBOT_CODE_1002", "Only plan version 1 is supported", "$.version");
  if (!Array.isArray(parsed.steps) || parsed.steps.length < 1 || parsed.steps.length > MAX_STEPS) return failure("AUTOBOT_CODE_1002", "Plan requires 1–12 steps", "$.steps");
  const ids = new Set();
  const steps = [];
  for (let i = 0; i < parsed.steps.length; i++) {
    const result = validateStep(parsed.steps[i], i);
    if (result.error) return { ok: false, error: result.error };
    if (ids.has(result.step.id)) return failure("AUTOBOT_CODE_1002", "Step ids must be unique", "$.steps[" + i + "].id");
    ids.add(result.step.id); steps.push(result.step);
  }
  for (let i = 0; i < steps.length; i++) {
    for (const dependency of steps[i].depends_on) {
      if (!ids.has(dependency) || dependency === steps[i].id) return failure("AUTOBOT_CODE_1002", "Dependency must reference another existing step", "$.steps[" + i + "].depends_on");
    }
  }
  if (hasCycle(steps)) return failure("AUTOBOT_CODE_1005", "Step dependencies contain a cycle", "$.steps");
  const intentResult = validateIntent(parsed.intent);
  if (intentResult.error) return { ok: false, error: intentResult.error };
  if (parsed.output !== undefined) {
    const safe = validateJsonValue(parsed.output, "$.output");
    if (!safe.ok) return failure("AUTOBOT_CODE_1002", safe.message, safe.path);
  }
  const plan = {
    version: 1,
    steps,
    ...(intentResult.intent ? { intent: intentResult.intent } : {}),
    ...(parsed.output !== undefined ? { output: parsed.output } : {}),
    execution: { mode: "disabled", executable: false, tools_invoked: 0 },
    approval_gate: {
      required: Boolean(intentResult.intent),
      status: intentResult.intent ? "not_requested" : "not_applicable",
      note: "This endpoint validates a proposal only. It does not execute tools or create an approval."
    }
  };
  const serialized = JSON.stringify(plan);
  if (serialized.length > MAX_PLAN_BYTES) return failure("AUTOBOT_CODE_1004", "Compiled plan exceeds 32 KiB");
  return { ok: true, plan, limits: { maxSourceChars: MAX_SOURCE_CHARS, maxSteps: MAX_STEPS, maxPlanBytes: MAX_PLAN_BYTES } };
}
