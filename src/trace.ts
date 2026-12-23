import type { TraceSample } from "./breaths.ts";

/** One point of the kit's breathing trace. The time is a number or a Long object, in microseconds. */
export type RawPoint = { value?: number | null; timestamp?: unknown; stable?: boolean | null };

/** Turns the kit's overlapping windows into one run of new samples that starts at time zero. */
export class TraceReader {
  #startUs: number | undefined;
  #lastUs = -Infinity;

  read(points: readonly RawPoint[]): TraceSample[] {
    const fresh: TraceSample[] = [];
    for (const { value, timestamp, stable } of points) {
      const clockUs = timestamp == null ? NaN : Number(String(timestamp));
      if (typeof value !== "number" || !(clockUs > this.#lastUs)) continue;
      this.#lastUs = clockUs;
      this.#startUs ??= clockUs;
      fresh.push({ value, timeUs: clockUs - this.#startUs, stable: stable === true });
    }
    return fresh;
  }
}
