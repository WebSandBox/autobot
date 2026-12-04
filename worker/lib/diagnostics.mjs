const DEFINITIONS = Object.freeze({
  AUTH_REQUIRED: { code: "AUTOBOT_AUTH_1001", title: "Authentication required", retryable: false },
  CSRF_FAILED: { code: "AUTOBOT_AUTH_1002", title: "Request verification failed", retryable: false },
  HUMAN_APPROVAL_REQUIRED: { code: "AUTOBOT_AUTH_1003", title: "Human approval required", retryable: false },
  INVALID_JSON: { code: "AUTOBOT_INPUT_1001", title: "Invalid JSON", retryable: false },
  INVALID_REQUEST: { code: "AUTOBOT_INPUT_1002", title: "Invalid request", retryable: false },
  UNSUPPORTED_ACTION: { code: "AUTOBOT_INPUT_1003", title: "Unsupported action", retryable: false },
  PAYLOAD_TOO_LARGE: { code: "AUTOBOT_INPUT_1004", title: "Payload too large", retryable: false },
  RESOURCE_NOT_FOUND: { code: "AUTOBOT_RESOURCE_1001", title: "Resource not found", retryable: false },
  STATE_CONFLICT: { code: "AUTOBOT_STATE_1001", title: "State conflict", retryable: false },
  UPSTREAM_FAILURE: { code: "AUTOBOT_PROVIDER_1001", title: "Provider request failed", retryable: true },
  SERVICE_UNAVAILABLE: { code: "AUTOBOT_SERVICE_1001", title: "Service unavailable", retryable: true },
  INTERNAL_ERROR: { code: "AUTOBOT_SERVICE_1002", title: "Internal service error", retryable: true }
});

export function diagnosticFor(message, status = 400, explicitCode) {
  let key = explicitCode;
  if (!key) {
    const value = String(message || "").toLowerCase();
    if (status === 401 || /unauthorized|not authenticated/.test(value)) key = "AUTH_REQUIRED";
    else if (status === 403 || /csrf|human browser session|required to approve/.test(value)) key = /csrf/.test(value) ? "CSRF_FAILED" : "HUMAN_APPROVAL_REQUIRED";
    else if (status === 404 || /not found/.test(value)) key = "RESOURCE_NOT_FOUND";
    else if (status === 409 || /expired|already|conflict|integrity|no longer pending/.test(value)) key = "STATE_CONFLICT";
    else if (status === 413 || /exceeds|too large|maximum/.test(value)) key = "PAYLOAD_TOO_LARGE";
    else if (status === 502 || /provider api http|upstream/.test(value)) key = "UPSTREAM_FAILURE";
    else if (status >= 500) key = "SERVICE_UNAVAILABLE";
    else if (/unsupported|disabled action/.test(value)) key = "UNSUPPORTED_ACTION";
    else if (/valid json/.test(value)) key = "INVALID_JSON";
    else key = "INVALID_REQUEST";
  }
  const definition = DEFINITIONS[key] || DEFINITIONS.INTERNAL_ERROR;
  return { code: definition.code, title: definition.title, status, retryable: definition.retryable };
}

export function diagnosticFields(message, status = 400, explicitCode) {
  return { diagnostic: diagnosticFor(message, status, explicitCode) };
}
