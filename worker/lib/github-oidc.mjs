const ISSUER = "https://token.actions.githubusercontent.com";
const AUDIENCE = "autobot-v0-preview-smoke";
const JWKS_URL = ISSUER + "/.well-known/jwks";
const EXPECTED = Object.freeze({
  repository: "WebSandBox/autobot",
  repository_id: "1479670348",
  repository_owner: "WebSandBox",
  ref: "refs/heads/main",
  repository_owner_id: "330646471",
  event_name: "workflow_dispatch",
  workflow_ref: "WebSandBox/autobot/.github/workflows/autobot-v0-preview-smoke.yml@refs/heads/main"
});
const consumedRuns = new Set();

const decode = value => {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  return Uint8Array.from(atob(padded), char => char.charCodeAt(0));
};
const decodeJson = value => JSON.parse(new TextDecoder().decode(decode(value)));

export async function verifyGitHubActionsOidc(token, { fetchImpl = fetch, now = Date.now() } = {}) {
  if (typeof token !== "string" || token.length < 32 || token.length > 16384) {
    throw new Error("Invalid GitHub Actions identity token");
  }
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Malformed identity token");
  const header = decodeJson(parts[0]);
  const claims = decodeJson(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string" || header.jku || header.x5u || header.jwk) {
    throw new Error("Unsupported identity token signature");
  }

  const jwksResponse = await fetchImpl(JWKS_URL, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(5000)
  });
  if (!jwksResponse.ok) throw new Error("GitHub signing keys unavailable");
  const jwks = await jwksResponse.json();
  const jwk = Array.isArray(jwks.keys) ? jwks.keys.find(key =>
    key.kid === header.kid && key.kty === "RSA" && (!key.alg || key.alg === "RS256")
  ) : null;
  if (!jwk) throw new Error("Unknown GitHub signing key");

  const publicKey = await crypto.subtle.importKey(
    "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
  );
  const signed = new TextEncoder().encode(parts[0] + "." + parts[1]);
  const validSignature = await crypto.subtle.verify(
    { name: "RSASSA-PKCS1-v1_5" }, publicKey, decode(parts[2]), signed
  );
  if (!validSignature) throw new Error("Invalid GitHub identity signature");

  const current = Math.floor(now / 1000);
  if (claims.iss !== ISSUER) throw new Error("Unexpected identity issuer");
  if (claims.aud !== AUDIENCE && !(Array.isArray(claims.aud) && claims.aud.includes(AUDIENCE))) {
    throw new Error("Unexpected identity audience");
  }
  if (!Number.isFinite(claims.exp) || claims.exp <= current ||
      (Number.isFinite(claims.nbf) && claims.nbf > current + 30) ||
      (Number.isFinite(claims.iat) && claims.iat > current + 60)) {
    throw new Error("Expired or not-yet-valid identity token");
  }
  for (const [key, expected] of Object.entries(EXPECTED)) {
    if (claims[key] !== expected) throw new Error("Identity is not authorized for this workflow");
  }
  const allowedSubjects = [
    "repo:WebSandBox/autobot:ref:refs/heads/main",
    "repo:WebSandBox@330646471/autobot@1479670348:ref:refs/heads/main"
  ];
  if (!allowedSubjects.includes(claims.sub)) throw new Error("Identity subject is not authorized");
  if (String(claims.run_attempt) !== "1" ||
      !/^\d+$/.test(String(claims.run_id || "")) ||
      typeof claims.jti !== "string" || !claims.jti) {
    throw new Error("Workflow run is not eligible for a smoke request");
  }
  if (consumedRuns.has(claims.run_id)) throw new Error("This workflow run already used its smoke allowance");
  consumedRuns.add(claims.run_id);
  if (consumedRuns.size > 512) consumedRuns.delete(consumedRuns.values().next().value);
  return claims;
}
