import { join } from "node:path";
import { app, dialog, session } from "electron";
import { createAppServer } from "./appServer.ts";
import { setUpApplicationMenu } from "./applicationMenu.ts";
import { setUpBridge } from "./bridge.ts";
import { createCommandQueue } from "./commandQueue.ts";
import { log, openLog } from "./log.ts";
import { createMainWindow } from "./mainWindow.ts";
import { offerNativeApp } from "./nativeAppNotice.ts";
import { restrictPermissions } from "./permissions.ts";
import { readPort } from "./port.ts";
import { setUpQuitting } from "./quitting.ts";
import { setUpUpdates } from "./updates.ts";

/** Development only: the dev server of the page, which reloads it by itself. */
const { DESKTOP_DEV_URL } = process.env;

/** the one of `npx @reviewflow/app`, which the links of the webapp open */
const defaultPort = app.isPackaged ? 7450 : 7460;
/** given by `scripts/smoke.ts` */
const hiddenFlag = "--hidden";
const lockEveryMs = 250;
const lockTimeoutMs = 15_000;

const start = async (): Promise<void> => {
  if (!app.isPackaged) {
    // the one of Electron otherwise
    app.dock?.setIcon(join(import.meta.dirname, "../assets/icon-mac.png"));
  }
  log.info(`reviewflow ${app.getVersion()} on ${process.platform}`);
  const port = readPort(process.env.REVIEWFLOW_APP_PORT, defaultPort);
  const mainWindow = createMainWindow({
    startsHidden: process.argv.includes(hiddenFlag),
  });
  const { window, show } = mainWindow;
  let requestQuit = (): Promise<boolean> => Promise.resolve(true);
  const server = createAppServer({
    ports: [port, port + 1],
    mainWindow,
    devUrl: app.isPackaged ? null : (DESKTOP_DEV_URL ?? null),
    quit: () => requestQuit(),
  });
  const quitting = setUpQuitting(server, mainWindow);
  requestQuit = quitting.request;
  const updates = setUpUpdates({
    ask: mainWindow.ask,
    onChange: () => {
      if (!window.isDestroyed()) window.webContents.send("update");
    },
    prepareRestart: quitting.prepare,
    cancelRestart: async () => {
      quitting.cancel();
      await server.start();
    },
  });
  const commands = createCommandQueue((command) => {
    window.webContents.send("command", command);
  });
  setUpApplicationMenu({
    mainWindow,
    commands,
    updates,
    pageUrl: server.url,
  });
  setUpBridge({
    window,
    commands,
    pageUrl: server.url,
    updates,
  });
  restrictPermissions(session.defaultSession, server.url);
  app.on("activate", show);
  app.on("second-instance", show);
  await server.start();
  if (server.url() !== null) await offerNativeApp(mainWindow);
};

/** An AppImage starts the new version before the former one has quit. */
const takeLock = (): boolean => {
  const replaces = process.env.APPIMAGE_SILENT_INSTALL === "true";
  const deadline = Date.now() + (replaces ? lockTimeoutMs : 0);
  while (!app.requestSingleInstanceLock()) {
    if (Date.now() >= deadline) return false;
    // not one page is open yet: nothing else is to be done meanwhile
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, lockEveryMs);
  }
  return true;
};

const hasOwnProfile = app.commandLine.hasSwitch("user-data-dir");
if (!app.isPackaged && !hasOwnProfile) {
  // Apart from the installed app, which can then run at the same time.
  app.setPath("userData", join(app.getPath("appData"), "reviewflow dev"));
}
if (!app.isPackaged || hasOwnProfile) {
  app.setAppLogsPath(join(app.getPath("userData"), "logs"));
}
app.setAppUserModelId("com.christophehurpeau.reviewflow");
app.on("window-all-closed", () => {
  app.quit();
});

if (takeLock()) {
  openLog();
  process.on("uncaughtExceptionMonitor", (error) => {
    log.error("Uncaught", error);
  });
  process.on("unhandledRejection", (error) => {
    log.error("Unhandled", error);
  });
  // Electron is only ready once this module has run: an `await` never ends.
  // oxlint-disable-next-line unicorn/prefer-top-level-await -- see above
  app
    .whenReady()
    .then(start)
    .catch((error: unknown) => {
      log.error(error);
      dialog.showErrorBox(
        "reviewflow could not start",
        error instanceof Error ? error.message : String(error),
      );
      app.exit(1);
    });
} else {
  app.quit();
}
