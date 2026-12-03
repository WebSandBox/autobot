import test from "node:test";
import assert from "node:assert/strict";
import { diagnosticFor } from "../worker/lib/diagnostics.mjs";

test("diagnostics expose stable codes, titles, status and retryability", () => {
  const cases = [
    [401, "Invalid credentials", "AUTOBOT_AUTH_1001", "Authentication required", false],
    [403, "CSRF validation failed", "AUTOBOT_AUTH_1002", "Request verification failed", false],
    [403, "A human browser session is required to approve or reject", "AUTOBOT_AUTH_1003", "Human approval required", false],
    [400, "Valid JSON body required", "AUTOBOT_INPUT_1001", "Invalid JSON", false],
    [400, "Name is required", "AUTOBOT_INPUT_1002", "Invalid request", false],
    [400, "Unsupported action", "AUTOBOT_INPUT_1003", "Unsupported action", false],
    [413, "Request rejected", "AUTOBOT_INPUT_1004", "Payload too large", false],
    [404, "No such item", "AUTOBOT_RESOURCE_1001", "Resource not found", false],
    [409, "Record changed", "AUTOBOT_STATE_1001", "State conflict", false],
    [502, "Provider request failed", "AUTOBOT_PROVIDER_1001", "Provider request failed", true],
    [503, "Configuration database unavailable", "AUTOBOT_SERVICE_1001", "Service unavailable", true]
  ];
  for (const [status, message, code, title, retryable] of cases) {
    assert.deepEqual(diagnosticFor(message, status), { code, title, status, retryable }, message);
  }
});

test("an explicit diagnostic code takes precedence over error wording", () => {
  assert.deepEqual(diagnosticFor("Not found", 400, "INVALID_JSON"), {
    code: "AUTOBOT_INPUT_1001", title: "Invalid JSON", status: 400, retryable: false
  });
});
