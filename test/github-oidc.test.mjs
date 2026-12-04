import test from "node:test";
import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { verifyGitHubActionsOidc } from "../worker/lib/github-oidc.mjs";

const baseClaims = {
  iss: "https://token.actions.githubusercontent.com",
  aud: "autobot-v0-preview-smoke",
  repository: "WebSandBox/autobot",
  repository_id: "1479670348",
  repository_owner: "WebSandBox",
  ref: "refs/heads/main",
  repository_owner_id: "330646471",
  sub: "repo:WebSandBox/autobot:ref:refs/heads/main",
  event_name: "workflow_dispatch",
  workflow_ref: "WebSandBox/autobot/.github/workflows/autobot-v0-preview-smoke.yml@refs/heads/main",
  run_id: "987654321",
  run_attempt: "1",
  jti: "test-jti-1",
  iat: 2000000000,
  nbf: 2000000000,
  exp: 2000000300
};
const b64url = value => Buffer.from(value).toString("base64url");
async function signedToken(overrides = {}) {
  const pair = await webcrypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true, ["sign", "verify"]
  );
  const jwk = await webcrypto.subtle.exportKey("jwk", pair.publicKey);
  jwk.kid = "test-key";
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "test-key" }));
  const claims = b64url(JSON.stringify({ ...baseClaims, ...overrides }));
  const input = header + "." + claims;
  const signature = await webcrypto.subtle.sign(
    { name: "RSASSA-PKCS1-v1_5" }, pair.privateKey, new TextEncoder().encode(input)
  );
  return {
    token: input + "." + b64url(signature),
    fetchImpl: async url => {
      assert.equal(url, "https://token.actions.githubusercontent.com/.well-known/jwks");
      return new Response(JSON.stringify({ keys: [jwk] }), { status: 200 });
    }
  };
}

test("accepts a correctly signed OIDC token only for the pinned main workflow", async () => {
  const now = 2000000000000;
  const { token, fetchImpl } = await signedToken();
  const claims = await verifyGitHubActionsOidc(token, { fetchImpl, now });
  assert.equal(claims.repository, "WebSandBox/autobot");
  assert.equal(claims.run_id, "987654321");
});

test("rejects a token from a different repository even with a valid GitHub signature", async () => {
  const { token, fetchImpl } = await signedToken({ repository: "attacker/fork" });
  await assert.rejects(
    verifyGitHubActionsOidc(token, { fetchImpl, now: 2000000000000 }),
    /not authorized/
  );
});

test("rejects a token from another workflow branch", async () => {
  const { token, fetchImpl } = await signedToken({ ref: "refs/heads/feature" });
  await assert.rejects(
    verifyGitHubActionsOidc(token, { fetchImpl, now: 2000000000000 }),
    /not authorized/
  );
});

test("rejects a repeated smoke request for the same workflow run", async () => {
  const { token, fetchImpl } = await signedToken({ run_id: "987654322", jti: "test-jti-2" });
  await verifyGitHubActionsOidc(token, { fetchImpl, now: 2000000000000 });
  await assert.rejects(
    verifyGitHubActionsOidc(token, { fetchImpl, now: 2000000000000 }),
    /already used/
  );
});

test("rejects malformed tokens before fetching signing keys", async () => {
  await assert.rejects(verifyGitHubActionsOidc("not-a-jwt", {
    fetchImpl: async () => { throw new Error("must not fetch"); }
  }));
});
