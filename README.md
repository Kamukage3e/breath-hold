# Breath Hold

A desk stretch that is timed by your breathing. Each hold ends after a set number of breaths, so the break waits for you if you move or the reading is lost.

## The break

| Hold | Breaths |
|---|---|
| Neck right | 4 |
| Neck left | 4 |
| Open chest | 5 |
| Tall seat | 5 |

## Run it

Needs Node 24.12 or later, pnpm, and your own [Presage](https://physiology.presagetech.com) API key.

```
pnpm install --ignore-scripts
pnpm start
```

The first start downloads Electron. Choose **Use my camera**, paste your key and sit so that your face and chest are in view.

To try the app without a camera or key, choose **Try with simulated breathing**, or open https://kamukage3e.github.io/breath-hold/. That page is the `docs/` folder. `pnpm site` rebuilds it without Presage's kit, which runs only in the desktop app and is not ours to publish.

## How the camera is used

- `main.cjs` opens the window and allows the camera for this page only. The microphone and everything else are refused.
- `src/camera.ts` asks Presage SmartSpectra for its breathing measurements and passes on the chest trace.
- `src/trace.ts` removes samples that were already sent, because each update overlaps the last one.

## How a breath is counted

`src/breaths.ts` follows the breathing trace and counts one breath each time the trace turns from out to in. Small wobbles are ignored: a turn must be at least 35% of the recent breath height, and two breaths must be at least 1.5 seconds apart. Samples marked as unstable are not counted.

The first hold starts only after the reading has been steady for three seconds in a row (`SteadyCheck` in `src/routine.ts`). In our one camera test the first steady reading took 39 seconds, so the app waits with you instead of asking you to stretch while it searches.

## Recording a demo

`pnpm record out.mp4` runs the same app and films its window during a break. It needs `ffmpeg`. The camera picture is never on that window, and the screen where you type the key is not filmed. It also writes `out.jsonl`, with the time of each counted breath and each change of status.

`pnpm record out.mp4 person.mov` plays a video file to the app in place of the camera. Use a video only if the person in it agreed.

## Privacy

- The camera stays off until you tick the consent box and press **Start with camera**.
- The app does not record video or save breathing readings. Only the separate `pnpm record` command above writes files.
- The API key stays in memory until the app is closed.
- Presage's kit contacts Presage with your API key. Its usage reports are on by default; this app turns them off (`enableTelemetry: false` in `src/camera.ts`).

This is not a medical device and gives no health advice.

## Tests

```
pnpm test
pnpm types
```
