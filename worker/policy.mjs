export const LEASE_SECONDS = 30;
export const HEARTBEAT_SECONDS = 10;
export const RETRY_DELAYS_SECONDS = Object.freeze([5, 15, 45]);
export const DEFAULT_MAX_ATTEMPTS = 4; // initial attempt + at most three retries
export const NON_RETRYABLE_ERROR_CODES = new Set([
  "AUTH_INVALID", "CONFIG_INVALID", "INVALID_INPUT",
  "PERMISSION_DENIED", "UNSUPPORTED_OPERATION", "POLICY_VIOLATION"
]);
export function retryDelaySeconds(attemptCount) {
  const index = Math.max(0, Math.min(RETRY_DELAYS_SECONDS.length - 1, Number(attemptCount) - 1));
  return RETRY_DELAYS_SECONDS[index];
}
export function retryDecision(attemptCount, maxAttempts = DEFAULT_MAX_ATTEMPTS, errorCode = "", random = Math.random()) {
  const attempt = Math.max(0, Number(attemptCount) || 0);
  const maximum = Math.max(1, Number(maxAttempts) || DEFAULT_MAX_ATTEMPTS);
  if (NON_RETRYABLE_ERROR_CODES.has(String(errorCode).toUpperCase()) || attempt >= maximum) {
    return { retry: false, delaySeconds: 0 };
  }
  const sample = Math.max(0, Math.min(1, Number(random) || 0));
  const jittered = retryDelaySeconds(attempt) * (0.8 + sample * 0.4);
  return { retry: true, delaySeconds: Math.max(1, Math.round(jittered)) };
}
export function addSeconds(isoTime, seconds) {
  return new Date(Date.parse(isoTime) + seconds * 1000).toISOString();
}
