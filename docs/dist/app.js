// src/breaths.ts
var SECOND_US = 1e6;
var WINDOW_US = 12 * SECOND_US;
var MIN_HISTORY_US = 4 * SECOND_US;
var MIN_BREATH_US = 1.5 * SECOND_US;
var TURN_SHARE = 0.35;
var BreathCounter = class {
  #recent = [];
  #falling = false;
  #turn = 0;
  #lastBreathUs = -Infinity;
  #lastUs = -Infinity;
  /** Returns true when this sample completes a breath. */
  push(sample) {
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
    while (this.#recent[0].timeUs < sample.timeUs - WINDOW_US) this.#recent.shift();
    const values = this.#recent.map((s) => s.value);
    const needed = TURN_SHARE * (Math.max(...values) - Math.min(...values));
    this.#turn = this.#falling ? Math.min(this.#turn, sample.value) : Math.max(this.#turn, sample.value);
    if (needed === 0 || sample.timeUs - this.#recent[0].timeUs < MIN_HISTORY_US) return false;
    if (Math.abs(sample.value - this.#turn) <= needed) return false;
    this.#falling = !this.#falling;
    this.#turn = sample.value;
    if (this.#falling || sample.timeUs - this.#lastBreathUs < MIN_BREATH_US) return false;
    this.#lastBreathUs = sample.timeUs;
    return true;
  }
};

// src/no-camera.ts
var cameraSource = void 0;

// src/routine.ts
var SETTLE_US = 6e6;
var DESK_BREAK = [
  { name: "Neck, right", how: "Tip your right ear toward your right shoulder.", breaths: 4 },
  { name: "Neck, left", how: "Tip your left ear toward your left shoulder.", breaths: 4 },
  { name: "Open chest", how: "Hold your hands behind your back and lift your chest.", breaths: 5 },
  { name: "Tall seat", how: "Rest your hands on your legs and sit tall.", breaths: 5 }
];
var STEADY_US = 3e6;
var SteadyCheck = class {
  leftUs = STEADY_US;
  #sinceUs;
  /** Returns true once the reading has been steady for long enough, and from then on. */
  push(stable, nowUs) {
    if (this.leftUs === 0) return true;
    if (stable) this.#sinceUs ??= nowUs;
    else this.#sinceUs = void 0;
    this.leftUs = Math.max(0, STEADY_US - (nowUs - (this.#sinceUs ?? nowUs)));
    return this.leftUs === 0;
  }
};
var Routine = class {
  poses;
  index = 0;
  counted = 0;
  #countFromUs = 0;
  constructor(poses) {
    this.poses = poses;
  }
  get pose() {
    return this.poses[this.index];
  }
  /** Gives time to get into the first hold. */
  begin(nowUs) {
    this.#countFromUs = nowUs + SETTLE_US;
  }
  settling(nowUs) {
    return nowUs < this.#countFromUs;
  }
  /** Returns true when the breath counted toward the current hold. */
  breath(nowUs) {
    if (!this.pose || this.settling(nowUs)) return false;
    this.counted++;
    if (this.counted === this.pose.breaths) this.skip(nowUs);
    return true;
  }
  skip(nowUs) {
    if (!this.pose) return;
    this.index++;
    this.counted = 0;
    this.#countFromUs = nowUs + SETTLE_US;
  }
};

// src/source.ts
var SAMPLE_MS = 33;
var WARM_UP_MS = 5e3;
var BREATH_MS = 4600;
function simulatedSample(ms) {
  const phase = 2 * Math.PI * ms / BREATH_MS;
  const value = Math.sin(phase) + 0.18 * Math.sin(2 * phase + 0.6) + 0.12 * Math.sin(phase / 7);
  return { value, timeUs: ms * 1e3, stable: ms > WARM_UP_MS };
}
function simulatedSource() {
  let timer;
  return {
    async start(onSample2, onHint) {
      const from = performance.now();
      onHint("");
      timer = setInterval(() => onSample2(simulatedSample(performance.now() - from)), SAMPLE_MS);
    },
    async stop() {
      clearInterval(timer);
    }
  };
}

// src/app.ts
var VISIBLE_US = 2e7;
function byId(id, type) {
  const el = document.getElementById(id);
  if (!(el instanceof type)) throw new Error(`missing #${id}`);
  return el;
}
var text = (id, value) => {
  const el = byId(id, HTMLElement);
  if (el.textContent !== value) el.textContent = value;
};
var current;
var canvas = byId("wave", HTMLCanvasElement);
var example = { trace: [], marks: /* @__PURE__ */ new Set(), nowUs: VISIBLE_US };
var shown = example;
var exampleCounter = new BreathCounter();
for (let ms = 0; ms <= VISIBLE_US / 1e3; ms += 33) {
  const sample = { ...simulatedSample(ms), stable: true };
  example.trace.push(sample);
  if (exampleCounter.push(sample)) example.marks.add(sample.timeUs);
}
function status(b) {
  if (b.hint) return b.hint;
  if (b.check.leftUs > 0) return b.stable ? "Found it. Stay still." : "Looking for your breathing. This can take 40 seconds or more.";
  if (!b.stable) return "Lost your breathing. Hold still, the count is waiting.";
  return b.routine.settling(b.nowUs) ? "Move into position." : "Breathe normally.";
}
function render(b) {
  const { pose, poses, index, counted } = b.routine;
  if (!pose) return;
  const checking = b.check.leftUs > 0;
  const left = checking ? Math.ceil(b.check.leftUs / 1e6) : pose.breaths - counted;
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
function drawWave() {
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
    const x = (s) => w * 0.86 * (1 - (b.nowUs - s.timeUs) / VISIBLE_US);
    const y = (s) => h * 0.88 - (s.value - min) / height * h * 0.72;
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
function clearBreak() {
  shown = example;
  byId("mode", HTMLElement).hidden = true;
  drawWave();
}
async function finish(screen) {
  const b = current;
  if (!b) return;
  current = void 0;
  text("summary", `${b.breaths} breaths in ${Math.round(b.nowUs / 6e7) || "under 1"} min.`);
  document.body.dataset["screen"] = screen;
  if (screen !== "done") clearBreak();
  await b.source.stop();
}
function onSample(b, sample) {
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
async function begin(source, simulated) {
  const b = {
    source,
    counter: new BreathCounter(),
    routine: new Routine(DESK_BREAK),
    check: new SteadyCheck(),
    trace: [],
    marks: /* @__PURE__ */ new Set(),
    breaths: 0,
    nowUs: 0,
    stable: false,
    hint: ""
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
    }
  );
}
async function cameraFailed(reason) {
  text("camera-error", reason);
  await finish("camera").catch(() => {
  });
}
byId("use-camera", HTMLButtonElement).classList.toggle("primary", cameraSource !== void 0);
byId("simulate", HTMLButtonElement).classList.toggle("primary", cameraSource === void 0);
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
  begin(cameraSource(byId("key", HTMLInputElement).value.trim()), false).catch((err) => {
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
