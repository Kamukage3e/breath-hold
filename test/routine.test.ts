import assert from "node:assert/strict";
import { test } from "node:test";
import { Routine, SETTLE_US } from "../src/routine.ts";

const POSES = [
  { name: "First", how: "Do this.", breaths: 2 },
  { name: "Second", how: "Then this.", breaths: 1 },
];

test("a hold ends after its breaths, and the next one starts", () => {
  const r = new Routine(POSES);
  r.breath(1);
  assert.equal(r.pose?.name, "First");
  assert.equal(r.counted, 1);
  r.breath(2);
  assert.equal(r.pose?.name, "Second");
  assert.equal(r.counted, 0);
});

test("breaths while changing position do not count", () => {
  const r = new Routine(POSES);
  r.breath(1);
  r.breath(2);
  assert.equal(r.breath(2 + SETTLE_US - 1), false);
  assert.equal(r.pose?.name, "Second");
  assert.equal(r.breath(2 + SETTLE_US), true);
  assert.equal(r.pose, undefined);
});

test("skipping moves on, and nothing counts after the end", () => {
  const r = new Routine(POSES);
  r.skip(1);
  r.skip(2);
  assert.equal(r.pose, undefined);
  assert.equal(r.breath(SETTLE_US * 9), false);
});
