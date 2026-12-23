export type TraceSample = { value: number; timeUs: number; stable: boolean };

const SECOND_US = 1_000_000;
/** One whole breath at 5 a minute, the slowest rate Presage recommends. */
const WINDOW_US = 12 * SECOND_US;
const MIN_HISTORY_US = 4 * SECOND_US;
/** 40 breaths a minute, the fastest rate Presage recommends. */
const MIN_BREATH_US = 1.5 * SECOND_US;
/** How far the wave must turn back, as a share of its recent height, to be a real turn. */
const TURN_SHARE = 0.35;

/**
 * Counts whole breaths in a breathing wave. A breath is done when the next one starts to rise.
 * ponytail: height is relative, so noise with no person in view would count; `stable` is the guard for that.
 */
export class BreathCounter {
  #recent: TraceSample[] = [];
  #falling = false;
  #turn = 0;
  #lastBreathUs = -Infinity;
  #lastUs = -Infinity;

  /** Returns true when this sample completes a breath. */
  push(sample: TraceSample): boolean {
    if (sample.timeUs <= this.#lastUs) return false;
    this.#lastUs = sample.timeUs;
    if (!sample.stable) {
      this.#recent = [];
      return false;
    }
    if (this.#recent.length === 0) {
      this.#falling = false;
      this.#turn = sample.value;
    }
    this.#recent.push(sample);
    while (this.#recent[0]!.timeUs < sample.timeUs - WINDOW_US) this.#recent.shift();

    const values = this.#recent.map((s) => s.value);
    const needed = TURN_SHARE * (Math.max(...values) - Math.min(...values));
    this.#turn = this.#falling ? Math.min(this.#turn, sample.value) : Math.max(this.#turn, sample.value);
    if (needed === 0 || sample.timeUs - this.#recent[0]!.timeUs < MIN_HISTORY_US) return false;
    if (Math.abs(sample.value - this.#turn) <= needed) return false;

    this.#falling = !this.#falling;
    this.#turn = sample.value;
    if (this.#falling || sample.timeUs - this.#lastBreathUs < MIN_BREATH_US) return false;
    this.#lastBreathUs = sample.timeUs;
    return true;
  }
}
