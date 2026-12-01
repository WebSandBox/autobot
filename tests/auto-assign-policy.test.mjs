import test from "node:test";
import assert from "node:assert/strict";
import { eligibleAssignees } from "../scripts/auto-assign-policy.mjs";

test("excludes the author when the only candidate is the author", () => {
  assert.deepEqual(eligibleAssignees(["zskbot"], "zskbot"), []);
});

test("keeps another candidate and excludes the author", () => {
  assert.deepEqual(
    eligibleAssignees(["zskbot", "maintainer-a"], "zskbot"),
    ["maintainer-a"],
  );
});

test("deduplicates candidates without changing their display casing", () => {
  assert.deepEqual(
    eligibleAssignees(["Maintainer-A", "maintainer-a", "zskbot"], "other-user"),
    ["Maintainer-A", "zskbot"],
  );
});
