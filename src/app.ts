import { BreathCounter, type TraceSample } from "./breaths.ts";
import { cameraSource } from "#camera";
import { DESK_BREAK, Routine, SteadyCheck } from "./routine.ts";
import { simulatedSample, simulatedSource, type BreathSource } from "./source.ts";

const VISIBLE_US = 20_000_000;

function byId<T extends HTMLElement>(id: string, type: new () => T): T {
  const el = document.getElementById(id);
  if (!(el instanceof type)) throw new Error(`missing #${id}`);
  return el;
}

const text = (id: string, value: string): void => {
  const el = byId(id, HTMLElement);
  if (el.textContent !== value) el.textContent = value;
};

type Wave = { trace: TraceSample[]; marks: Set<number>; nowUs: number };

type Break = Wave & {
  source: BreathSource;
  counter: BreathCounter;
  routine: Routine;
  check: SteadyCheck;
  breaths: number;
  stable: boolean;
  hint: string;
};

let current: Break | undefined;
const canvas = byId("wave", HTMLCanvasElement);

/** A still picture of what the app does, shown until a break starts. */
const example: Wave = { trace: [], marks: new Set(), nowUs: VISIBLE_US };
/** The final screen keeps the wave of the break that just ended. */
let shown = example;
const exampleCounter = new BreathCounter();
for (let ms = 0; ms <= VISIBLE_US / 1000; ms += 33) {
  const sample = { ...simulatedSample(ms), stable: true };
  example.trace.push(sample);
  if (exampleCounter.push(sample)) example.marks.add(sample.timeUs);
}

function status(b: Break): string {
  if (b.hint) return b.hint;
  if (b.check.leftUs > 0) return b.stable ? "Found it. Stay still." : "Looking for your breathing. This can take 40 seconds or more.";
  if (!b.stable) return "Lost your breathing. Hold still, the count is waiting.";
  return b.routine.settling(b.nowUs) ? "Move into position." : "Breathe normally.";
}

function render(b: Break): void {
  const { pose, poses, index, counted } = b.routine;
  if (!pose) return;
  const checking = b.check.leftUs > 0;
  const left = checking ? Math.ceil(b.check.leftUs / 1_000_000) : pose.breaths - counted;
  text("pose", checking ? "First, sit still" : pose.name);
  text("how", checking ? "Sit tall and face a light, with your chest in view. The first stretch comes next." : pose.how);
  text("left", String(left));
  text("unit", checking ? "steady seconds to go" : left === 1 ? "breath left" : "breaths left");
  byId("skip", HTMLButtonElement).hidden = checking;
  text("status", status(b));
  const items = poses.map((p, i) => {
    const li = document.createElement("li");
    const filled = i < index ? p.breaths : i === index ? counted : 0;
    li.setAttribute("aria-label", `${p.name}: ${filled} of ${p.breaths} breaths`);
    for (let n = 0; n < p.breaths; n++) {
      const dot = document.createElement("i");
      dot.classList.toggle("on", n < filled);
      li.append(dot);
    }
    return li;
  });
  byId("progress", HTMLOListElement).replaceChildren(...items);
}

function drawWave(): void {
  const ctx = canvas.getContext("2d");
  const { clientWidth: w, clientHeight: h } = canvas;
  if (!ctx) return;
  const scale = window.devicePixelRatio;
  canvas.width = w * scale;
  canvas.height = h * scale;
  ctx.scale(scale, scale);
  const b = shown;
  if (b.trace.length > 1) {
    const colour = getComputedStyle(document.documentElement);
    const values = b.trace.map((s) => s.value);
    const min = Math.min(...values);
    const height = Math.max(...values) - min || 1;
    const x = (s: TraceSample) => w * 0.86 * (1 - (b.nowUs - s.timeUs) / VISIBLE_US);
    const y = (s: TraceSample) => h * 0.88 - ((s.value - min) / height) * h * 0.72;
    ctx.lineWidth = 6;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.strokeStyle = colour.getPropertyValue("--pine");
    ctx.beginPath();
    for (const s of b.trace) ctx.lineTo(x(s), y(s));
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.fillStyle = colour.getPropertyValue("--marigold");
    for (const s of b.trace) {
      if (!b.marks.has(s.timeUs)) continue;
      ctx.beginPath();
      ctx.arc(x(s), y(s), 13, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    }
  }
  if (current) requestAnimationFrame(drawWave);
}
new ResizeObserver(drawWave).observe(canvas);

function clearBreak(): void {
  shown = example;
  byId("mode", HTMLElement).hidden = true;
  drawWave();
}

async function finish(screen: "ready" | "camera" | "done"): Promise<void> {
  const b = current;
  if (!b) return;
  current = undefined;
  text("summary", `${b.breaths} breaths in ${Math.round(b.nowUs / 60_000_000) || "under 1"} min.`);
  document.body.dataset["screen"] = screen;
  if (screen !== "done") clearBreak();
  await b.source.stop();
}

function onSample(b: Break, sample: TraceSample): void {
  if (b !== current) return;
  b.nowUs = sample.timeUs;
  b.stable = sample.stable;
  b.trace.push(sample);
  while (b.trace[0] && b.trace[0].timeUs < b.nowUs - VISIBLE_US) b.trace.shift();
  const waiting = b.check.leftUs > 0;
  if (b.check.push(sample.stable, sample.timeUs) && waiting) b.routine.begin(sample.timeUs);
  if (b.counter.push(sample) && b.check.leftUs === 0 && b.routine.breath(sample.timeUs)) {
    b.breaths++;
    b.marks.add(sample.timeUs);
  }
  if (b.routine.pose) render(b);
  else void finish("done");
}

async function begin(source: BreathSource, simulated: boolean): Promise<void> {
  const b: Break = {
    source,
    counter: new BreathCounter(),
    routine: new Routine(DESK_BREAK),
    check: new SteadyCheck(),
    trace: [],
    marks: new Set(),
    breaths: 0,
    nowUs: 0,
    stable: false,
    hint: "",
  };
  current = b;
  shown = b;
  byId("mode", HTMLElement).hidden = !simulated;
  document.body.dataset["screen"] = "hold";
  render(b);
  requestAnimationFrame(drawWave);
  await source.start(
    (sample) => onSample(b, sample),
    (hint) => {
      b.hint = hint;
      if (b === current) render(b);
    },
    (reason) => {
      if (b === current) void cameraFailed(reason);
    },
  );
}

async function cameraFailed(reason: string): Promise<void> {
  text("camera-error", reason);
  await finish("camera").catch(() => {
    // The kit may refuse to stop after an error. The break has already ended on screen.
  });
}

// In a browser only the simulation can run, so it is the main button there.
byId("use-camera", HTMLButtonElement).classList.toggle("primary", cameraSource !== undefined);
byId("simulate", HTMLButtonElement).classList.toggle("primary", cameraSource === undefined);
byId("simulate", HTMLButtonElement).addEventListener("click", () => void begin(simulatedSource(), true));

byId("use-camera", HTMLButtonElement).addEventListener("click", () => {
  document.body.dataset["screen"] = "camera";
  text("camera-error", cameraSource ? "" : "The camera works only in the desktop app. Go back and try the simulation.");
  byId("camera-start", HTMLButtonElement).disabled = !cameraSource;
  byId("key", HTMLInputElement).focus();
});
byId("camera-back", HTMLButtonElement).addEventListener("click", () => {
  document.body.dataset["screen"] = "ready";
  byId("use-camera", HTMLButtonElement).focus();
});
byId("camera-form", HTMLFormElement).addEventListener("submit", (event) => {
  event.preventDefault();
  if (!cameraSource) return;
  text("camera-error", "");
  begin(cameraSource(byId("key", HTMLInputElement).value.trim()), false).catch((err: unknown) => {
    // A failure already shown has ended the break, and its reason is the clearer one.
    if (current) void cameraFailed(`The camera could not start: ${err instanceof Error ? err.message : String(err)}`);
  });
});
byId("again", HTMLButtonElement).addEventListener("click", () => {
  document.body.dataset["screen"] = "ready";
  clearBreak();
  byId("simulate", HTMLButtonElement).focus();
});
byId("stop", HTMLButtonElement).addEventListener("click", () => void finish("ready"));
byId("skip", HTMLButtonElement).addEventListener("click", () => {
  if (!current) return;
  current.routine.skip(current.nowUs);
  if (current.routine.pose) render(current);
  else void finish("done");
});
