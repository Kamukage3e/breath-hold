import assert from "node:assert/strict";
import { test } from "node:test";
import { BreathCounter, type TraceSample } from "../src/breaths.ts";

const HZ = 30;
const SECOND_US = 1_000_000;

/** A breathing wave; the noise is fixed, so every run sees the same samples. */
function wave(o: { perMinute: number; seconds: number; size?: number; noise?: number; drift?: number; startUs?: number }): TraceSample[] {
  const { perMinute, seconds, size = 1, noise = 0, drift = 0, startUs = 0 } = o;
  return Array.from({ length: seconds * HZ }, (_, i) => {
    const t = i / HZ;
    const breath = size * Math.sin((2 * Math.PI * perMinute * t) / 60);
    const jitter = noise * size * Math.sin(i * 12.9898) * Math.cos(i * 78.233);
    return { value: breath + jitter + drift * t, timeUs: startUs + t * SECOND_US, stable: true };
  });
}

function count(samples: TraceSample[], counter = new BreathCounter()): number {
  return samples.filter((s) => counter.push(s)).length;
}

for (const perMinute of [6, 12, 20, 30]) {
  test(`${perMinute} breaths a minute are counted to within one`, () => {
    const n = count(wave({ perMinute, seconds: 60, noise: 0.1 }));
    assert.ok(Math.abs(n - perMinute) <= 1, `counted ${n}`);
  });
}

test("the size of the wave does not matter, because the units are arbitrary", () => {
  const small = count(wave({ perMinute: 12, seconds: 60, size: 0.01, noise: 0.1 }));
  const large = count(wave({ perMinute: 12, seconds: 60, size: 500, noise: 0.1 }));
  assert.equal(small, large);
});

test("slow posture drift is not a breath", () => {
  const n = count(wave({ perMinute: 12, seconds: 60, drift: 0.05 }));
  assert.ok(Math.abs(n - 12) <= 1, `counted ${n}`);
});

test("nothing is counted while the signal is not trusted", () => {
  assert.equal(count(wave({ perMinute: 12, seconds: 60 }).map((s) => ({ ...s, stable: false }))), 0);
});

test("a flat line is no breath", () => {
  assert.equal(count(wave({ perMinute: 12, seconds: 60, size: 0 })), 0);
});

test("samples sent again are not counted again", () => {
  const samples = wave({ perMinute: 12, seconds: 30 });
  const counter = new BreathCounter();
  assert.ok(count(samples, counter) > 0);
  assert.equal(count(samples, counter), 0);
});

test("a big movement does not stop the breaths after it from counting", () => {
  const counter = new BreathCounter();
  count(wave({ perMinute: 12, seconds: 20 }), counter);
  count(wave({ perMinute: 60, seconds: 1, size: 30, startUs: 20 * SECOND_US }), counter);
  const after = count(wave({ perMinute: 12, seconds: 40, startUs: 21 * SECOND_US }), counter);
  assert.ok(after >= 5 && after <= 8, `counted ${after} of 8`);
});
