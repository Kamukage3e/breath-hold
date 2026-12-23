"use strict";
// Runs the unchanged app and records its window during a break.
//   pnpm record out.mp4              live camera
//   pnpm record out.mp4 person.mov   plays the video file in place of the camera
// Recording starts when the break starts, so the screen with the API key is never captured.
// Writes out.mp4 and out.jsonl (one line each time the breath count or status changes).
const { execFileSync, spawn } = require("node:child_process");
const { createWriteStream, mkdtempSync, rmSync } = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { app } = require("electron");

const FRAME_MS = 100;
const CAMERA_FPS = 30; // Chromium plays an MJPEG camera file at this rate.
const RECORDED_SCREENS = ["hold", "done"];

const [outArg, personArg] = process.argv.slice(2);
if (!outArg?.endsWith(".mp4")) {
  console.error("Usage: pnpm record out.mp4 [person.mov]");
  process.exit(1);
}
const out = path.resolve(outArg);

if (personArg) {
  const temp = mkdtempSync(path.join(os.tmpdir(), "breath-hold-"));
  app.on("quit", () => rmSync(temp, { recursive: true, force: true }));
  const camera = path.join(temp, "camera.mjpeg");
  const fit = "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:-1:-1";
  execFileSync("ffmpeg", ["-v", "error", "-i", path.resolve(personArg), "-an", "-vf", fit, "-r", String(CAMERA_FPS), "-pix_fmt", "yuvj420p", "-c:v", "mjpeg", "-q:v", "3", camera]);
  app.commandLine.appendSwitch("use-fake-device-for-media-stream");
  app.commandLine.appendSwitch("use-file-for-fake-video-capture", camera);
}

const READ_STATE = `({
  screen: document.body.dataset.screen,
  simulated: !document.getElementById("mode").hidden,
  pose: document.getElementById("pose").textContent,
  counted: document.querySelectorAll("#progress i.on").length,
  status: document.getElementById("status").textContent,
  summary: document.getElementById("summary").textContent,
})`;

app.on("browser-window-created", (_event, window) => {
  let encoder;
  let log;
  let startedMs = 0;
  let last = "";
  let closed = false;

  const finish = () => {
    closed = true;
    encoder?.stdin.end();
    log?.end();
  };
  window.on("close", finish);

  const tick = async () => {
    if (closed) return;
    const state = await window.webContents.executeJavaScript(READ_STATE);
    if (RECORDED_SCREENS.includes(state.screen)) {
      if (!encoder) {
        startedMs = Date.now();
        log = createWriteStream(out.replace(/\.mp4$/, ".jsonl"));
        encoder = spawn("ffmpeg", ["-v", "error", "-y", "-use_wallclock_as_timestamps", "1", "-f", "image2pipe", "-c:v", "mjpeg", "-i", "-", "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-r", "30", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"], detached: true });
        encoder.on("close", (code) => console.log(code === 0 ? `Saved ${out}` : `ffmpeg failed with ${code}`));
      }
      const line = JSON.stringify(state);
      if (line !== last) log.write(`${JSON.stringify({ ms: Date.now() - startedMs, ...state })}\n`);
      last = line;
      const image = await window.webContents.capturePage();
      if (!closed) encoder.stdin.write(image.toJPEG(90));
    }
    if (!closed) setTimeout(() => void run(), FRAME_MS);
  };
  const run = () => tick().catch((err) => {
    if (!closed) console.error("Recording stopped:", err.message);
    if (!closed) finish();
  });
  window.webContents.once("did-finish-load", run);
});

require("../main.cjs");
