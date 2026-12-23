import assert from "node:assert/strict";
import { test } from "node:test";
import { TraceReader } from "../src/trace.ts";

/** A real clock reading in microseconds, as the camera kit sends it. */
const NOW_US = 1_798_000_000_000_000;
const at = (offset: number, value = offset) => ({ value, timestamp: NOW_US + offset, stable: true });

test("a window that overlaps the last one gives only its new samples", () => {
  const reader = new TraceReader();
  assert.deepEqual(reader.read([at(0), at(10), at(20)]).map((s) => s.value), [0, 10, 20]);
  assert.deepEqual(reader.read([at(10), at(20), at(30)]).map((s) => s.value), [30]);
});

test("time starts at zero, so the break length is not counted from 1970", () => {
  const reader = new TraceReader();
  assert.deepEqual(reader.read([at(0), at(33_000)]).map((s) => s.timeUs), [0, 33_000]);
});

test("a timestamp sent as a big number object is read", () => {
  const long = { toString: () => String(NOW_US + 5) };
  const [first, second] = new TraceReader().read([at(0), { value: 1, timestamp: long, stable: true }]);
  assert.equal(first?.timeUs, 0);
  assert.equal(second?.timeUs, 5);
});

test("a sample with no value or time is dropped, and one with no stable mark is not trusted", () => {
  const samples = new TraceReader().read([{ value: null, timestamp: NOW_US }, { value: 1 }, { value: 2, timestamp: NOW_US }]);
  assert.deepEqual(samples, [{ value: 2, timeUs: 0, stable: false }]);
});
