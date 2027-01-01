import { join } from "node:path";
import { BrowserWindow, shell } from "electron";
import { externalUrl } from "./externalUrl.ts";
import { isSameOrigin } from "./origin.ts";

const retryMs = 1000;
const abortedCode = -3;

const openOutside = (url: string): void => {
  const opened = externalUrl(url);
  if (opened !== null) shell.openExternal(opened).catch(console.error);
};

export const createMainWindow = (url: string): BrowserWindow => {
  const window = new BrowserWindow({
    name: "main",
    windowStatePersistence: true,
    width: 1280,
    height: 800,
    webPreferences: {
      preload: join(import.meta.dirname, "preload.cjs"),
      sandbox: true,
      contextIsolation: true,
    },
  });
  const { webContents } = window;

  webContents.setWindowOpenHandler(({ url: opened }) => {
    openOutside(opened);
    return { action: "deny" };
  });
  // The page has what preload.cjs gives: no other site may take its place.
  webContents.on("will-navigate", (event) => {
    if (isSameOrigin(event.url, url)) return;
    event.preventDefault();
    openOutside(event.url);
  });

  const load = (): void => {
    if (window.isDestroyed()) return;
    // Told by `did-fail-load` too.
    window.loadURL(url).catch(() => {});
  };
  // In development, the dev server may start after the window.
  webContents.on("did-fail-load", (_event, code, _text, _url, isMainFrame) => {
    if (isMainFrame && code !== abortedCode) setTimeout(load, retryMs);
  });
  load();
  return window;
};
