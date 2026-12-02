import test from "node:test";
import assert from "node:assert/strict";
import { retryDecision, retryDelaySeconds, addSeconds, LEASE_SECONDS, HEARTBEAT_SECONDS, DEFAULT_MAX_ATTEMPTS } from "../worker/policy.mjs";
test("retry delays are 5, 15, and 45 seconds",()=>{assert.equal(retryDelaySeconds(1),5);assert.equal(retryDelaySeconds(2),15);assert.equal(retryDelaySeconds(3),45);});
test("default limit is one initial attempt plus three retries",()=>{assert.deepEqual(retryDecision(1),{retry:true,delaySeconds:5});assert.deepEqual(retryDecision(2),{retry:true,delaySeconds:15});assert.deepEqual(retryDecision(3),{retry:true,delaySeconds:45});assert.deepEqual(retryDecision(4),{retry:false,delaySeconds:0});});
test("custom attempt limit is enforced",()=>{assert.deepEqual(retryDecision(2,2),{retry:false,delaySeconds:0});});
test("lease expiry arithmetic is deterministic",()=>{assert.equal(addSeconds("2026-12-02T00:00:00.000Z",30),"2026-12-02T00:00:30.000Z");});

test("lease and heartbeat intervals stay within the safety window",()=>{assert.equal(LEASE_SECONDS,30);assert.equal(HEARTBEAT_SECONDS,10);assert.equal(DEFAULT_MAX_ATTEMPTS,4);});
