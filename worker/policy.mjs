export const LEASE_SECONDS = 30;
export const HEARTBEAT_SECONDS = 10;
export const RETRY_DELAYS_SECONDS = Object.freeze([5, 15, 45]);
export const DEFAULT_MAX_ATTEMPTS = 4; // initial attempt + at most three retries
export function retryDelaySeconds(attemptCount) {
  const index = Math.max(0, Math.min(RETRY_DELAYS_SECONDS.length - 1, Number(attemptCount) - 1));
  return RETRY_DELAYS_SECONDS[index];
}
export function retryDecision(attemptCount, maxAttempts = DEFAULT_MAX_ATTEMPTS) {
  const attempt = Math.max(0, Number(attemptCount) || 0);
  const maximum = Math.max(1, Number(maxAttempts) || DEFAULT_MAX_ATTEMPTS);
  return attempt >= maximum ? { retry: false, delaySeconds: 0 } : { retry: true, delaySeconds: retryDelaySeconds(attempt) };
}
export function addSeconds(isoTime, seconds) {
  return new Date(Date.parse(isoTime) + seconds * 1000).toISOString();
}
