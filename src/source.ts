import type { TraceSample } from "./breaths.ts";

/** Where breathing comes from: the camera, or a simulation for trying the app without one. */
export type BreathSource = {
  /** `onFail` means no more samples will come, so the break has to end. */
  start(onSample: (sample: TraceSample) => void, onHint: (hint: string) => void, onFail: (reason: string) => void): Promise<void>;
  stop(): Promise<void>;
};

const SAMPLE_MS = 33;
const WARM_UP_MS = 5_000;
const BREATH_MS = 4_600;

export function simulatedSample(ms: number): TraceSample {
  const phase = (2 * Math.PI * ms) / BREATH_MS;
  const value = Math.sin(phase) + 0.18 * Math.sin(2 * phase + 0.6) + 0.12 * Math.sin(phase / 7);
  return { value, timeUs: ms * 1000, stable: ms > WARM_UP_MS };
}

export function simulatedSource(): BreathSource {
  let timer: ReturnType<typeof setInterval> | undefined;
  return {
    async start(onSample, onHint) {
      const from = performance.now();
      onHint("");
      timer = setInterval(() => onSample(simulatedSample(performance.now() - from)), SAMPLE_MS);
    },
    async stop() {
      clearInterval(timer);
    },
  };
}
