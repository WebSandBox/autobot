import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const workflow = readFileSync(
  new URL("../.github/workflows/autobot-v0-preview-smoke.yml", import.meta.url),
  "utf8",
);
const previewOrigin = "https://autobot-cloud-api-preview.websandbox-autobot-staging.workers.dev";

// Inspect only the known workflow blocks and run the checked-in Node heredoc.
function capture(source, pattern, description) {
  const match = source.match(pattern);
  assert.ok(match, `Missing ${description}`);
  return match[1];
}

function job(name) {
  return capture(workflow, new RegExp(`^  ${name}:\\n((?:^ {4}[^\\n]*\\n|^\\n)*)`, "m"), `${name} job`);
}

test("both smoke jobs inherit the dedicated Preview API origin", () => {
  const origin = capture(workflow, /^env:\n(?:^ {2}[^\n]*\n)*?^ {2}API_ORIGIN: (\S+)[ \t]*$/m, "workflow API_ORIGIN");
  assert.equal(origin, previewOrigin);
  assert.equal([...workflow.matchAll(/^ +API_ORIGIN:/gm)].length, 1, "jobs and steps must not override the Preview origin");
});

test("the preflight runs on main without billable confirmation", () => {
  assert.match(job("preview-preflight"), /^    if: \$\{\{\s*github\.ref == 'refs\/heads\/main'\s*\}\}$/m);
});

test("the billable job requires a successful preflight and explicit confirmation on main", () => {
  const billable = job("v0-preview-smoke");
  assert.match(billable, /^    needs: preview-preflight$/m);
  const condition = capture(billable, /^    if: \$\{\{\s*(.*?)\s*\}\}$/m, "billable job condition");
  assert.deepEqual(condition.split(/\s*&&\s*/).sort(), [
    "github.ref == 'refs/heads/main'",
    "inputs.confirm_billable_generation == true",
    "needs.preview-preflight.result == 'success'",
  ]);

  const input = capture(workflow, /^      confirm_billable_generation:\n((?:^ {8}[^\n]*\n)*)/m, "confirmation input");
  assert.match(input, /^        type: boolean$/m);
  assert.match(input, /^        default: false$/m);
});

function runPreflight(scenario) {
  const source = capture(
    job("preview-preflight"),
    /^ {10}node --input-type=module <<'NODE'\n([\s\S]*?)^ {10}NODE$/m,
    "preflight Node heredoc",
  );
  // Use a subprocess because the workflow script uses ESM imports and top-level await.
  // Every fetch is stubbed; the child receives no provider credentials.
  const result = spawnSync(process.execPath, ["--input-type=module", "--eval", `
    import { strict as requestAssert } from "node:assert";
    const scenario = ${JSON.stringify(scenario)};
    let calls = 0;
    globalThis.fetch = async (url, options) => {
      requestAssert.equal(++calls, 1, "preflight makes exactly one request");
      requestAssert.equal(String(url), ${JSON.stringify(`${previewOrigin}/api/v1/v0/smoke`)});
      requestAssert.equal(options.method, "POST");
      requestAssert.equal(new Headers(options.headers).get("authorization"), "Bearer preflight-invalid-token");
      requestAssert.equal(options.body, undefined);
      requestAssert.ok(options.signal instanceof AbortSignal);
      console.log("Observed invalid-token request");
      if (scenario.networkError) throw new TypeError(scenario.networkError);
      return new Response(scenario.body, { status: scenario.status });
    };
    ${source}
  `], {
    env: { API_ORIGIN: previewOrigin },
    encoding: "utf8",
    timeout: 5_000,
  });
  assert.ifError(result.error);
  assert.match(result.stdout, /^Observed invalid-token request$/m, result.stderr);
  return result;
}

for (const [label, body] of [
  ["JSON error", '{"error":"invalid token"}'],
  ["non-JSON response", "Unauthorized"],
]) {
  test(`preflight accepts HTTP 401 with a ${label}`, () => {
    const result = runPreflight({ status: 401, body });
    assert.equal(result.status, 0, result.stderr);
  });
}

for (const [status, body, message] of [
  [200, "{}", /got 200: no error body/],
  [403, '{"error":"forbidden"}', /got 403: forbidden/],
  [404, "<h1>Not found</h1>", /got 404: no error body/],
  [503, '{"error":"unavailable"}', /got 503: unavailable/],
]) {
  test(`preflight fails on HTTP ${status} and reports what the endpoint returned`, () => {
    const result = runPreflight({ status, body });
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, message);
  });
}

test("preflight fails if the Preview endpoint cannot be reached", () => {
  const result = runPreflight({ networkError: "simulated connection failure" });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /TypeError: simulated connection failure/);
});
