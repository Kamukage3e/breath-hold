import assert from "node:assert/strict";
import { test } from "node:test";
import { Routine, SETTLE_US, STEADY_US, SteadyCheck } from "../src/routine.ts";

test("the break starts only after the reading has been steady without a gap", () => {
  const check = new SteadyCheck();
  assert.equal(check.push(false, 0), false);
  assert.equal(check.push(true, 10), false);
  assert.equal(check.push(true, 10 + STEADY_US - 1), false);
  assert.equal(check.push(false, 10 + STEADY_US), false);
  assert.equal(check.leftUs, STEADY_US);
  const again = 20 + STEADY_US;
  check.push(true, again);
  assert.equal(check.push(true, again + STEADY_US), true);
});

test("once the check has passed, losing the reading does not bring it back", () => {
  const check = new SteadyCheck();
  check.push(true, 0);
  check.push(true, STEADY_US);
  assert.equal(check.push(false, STEADY_US + 1), true);
});

test("there is time to get into the first hold after the check", () => {
  const r = new Routine(POSES);
  r.begin(100);
  assert.equal(r.breath(100 + SETTLE_US - 1), false);
  assert.equal(r.breath(100 + SETTLE_US), true);
  assert.equal(r.index, 0);
});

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
