import test from "node:test";
import assert from "node:assert/strict";
import { retryDecision, retryDelaySeconds, addSeconds, LEASE_SECONDS, HEARTBEAT_SECONDS, DEFAULT_MAX_ATTEMPTS } from "../worker/policy.mjs";
test("retry backoff bases are 5, 15, and 45 seconds",()=>{assert.equal(retryDelaySeconds(1),5);assert.equal(retryDelaySeconds(2),15);assert.equal(retryDelaySeconds(3),45);});
test("default policy permits three jittered retries after the initial attempt",()=>{
 assert.deepEqual(retryDecision(1,4,"TRANSIENT",0.5),{retry:true,delaySeconds:5});
 assert.deepEqual(retryDecision(2,4,"TRANSIENT",0.5),{retry:true,delaySeconds:15});
 assert.deepEqual(retryDecision(3,4,"TRANSIENT",0.5),{retry:true,delaySeconds:45});
 assert.deepEqual(retryDecision(4,4,"TRANSIENT",0.5),{retry:false,delaySeconds:0});
});
test("jitter remains within plus or minus twenty percent",()=>{
 const low=retryDecision(1,4,"TRANSIENT",0),high=retryDecision(1,4,"TRANSIENT",1);
 assert.equal(low.delaySeconds,4);assert.equal(high.delaySeconds,6);
});
test("permanent failure classes bypass retries",()=>{
 for(const code of ["AUTH_INVALID","CONFIG_INVALID","INVALID_INPUT","PERMISSION_DENIED","UNSUPPORTED_OPERATION","POLICY_VIOLATION"])
  assert.deepEqual(retryDecision(1,4,code),{retry:false,delaySeconds:0});
});
test("custom attempt limit is enforced",()=>{assert.deepEqual(retryDecision(2,2,"TRANSIENT"),{retry:false,delaySeconds:0});});
test("lease and heartbeat intervals stay within the safety window",()=>{assert.equal(LEASE_SECONDS,30);assert.equal(HEARTBEAT_SECONDS,10);assert.equal(DEFAULT_MAX_ATTEMPTS,4);});
test("lease expiry arithmetic is deterministic",()=>{assert.equal(addSeconds("2026-12-02T00:00:00.000Z",30),"2026-12-02T00:00:30.000Z");});
