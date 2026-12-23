"use strict";
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { app, BrowserWindow, session, systemPreferences } = require("electron");
const { bindSmartSpectraIpc } = require("@smartspectra/node-sdk/main");

const PAGE = path.join(__dirname, "index.html");
const PAGE_URL = pathToFileURL(PAGE).href;

app.whenReady().then(async () => {
  // Only this page may use the camera. Everything else, the microphone included, is refused.
  session.defaultSession.setPermissionRequestHandler(async (_contents, permission, allow, details) => {
    const cameraOnly = permission === "media" && details.mediaTypes?.length === 1 && details.mediaTypes[0] === "video";
    if (!cameraOnly || details.requestingUrl !== PAGE_URL) return allow(false);
    allow(process.platform !== "darwin" || (await systemPreferences.askForMediaAccess("camera")));
  });

  const window = new BrowserWindow({
    width: 1100,
    height: 760,
    webPreferences: {
      preload: require.resolve("@smartspectra/node-sdk/preload"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  bindSmartSpectraIpc(window);
  await window.loadFile(PAGE);
});

app.on("window-all-closed", () => app.quit());
