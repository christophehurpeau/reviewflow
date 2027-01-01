import { app, dialog, powerMonitor, session } from "electron";
import type { AppServer } from "./appServer.ts";
import { log } from "./log.ts";
import type { MainWindow } from "./mainWindow.ts";

/** most servers stop before it: nothing is shown then */
const sayAfterMs = 1000;

export interface Quitting {
  /** everything is stopped: the app may be quit, by the installer of an update */
  prepare: () => Promise<void>;
  /** the app goes on after `prepare` */
  cancel: () => void;
}

/** Quitting waits for what is being written to GitHub or to a checkout. */
export const setUpQuitting = (
  server: AppServer,
  { letClose }: MainWindow,
): Quitting => {
  let canQuit = false;
  let quitting: Promise<void> | null = null;

  /** until the writes are done, or the user no longer waits for them */
  const stopServer = async (): Promise<void> => {
    const stopped = server.stop();
    const closing = new AbortController();
    const given = Promise.withResolvers<null>();
    const timer = setTimeout(() => {
      dialog
        .showMessageBox({
          type: "info",
          message: "Finishing what is being written",
          detail: "reviewflow quits once it is done, in 30 seconds at most.",
          buttons: ["Quit Now"],
          signal: closing.signal,
        })
        .then(() => {
          given.resolve(null);
        })
        .catch(log.error);
    }, sayAfterMs);
    try {
      await Promise.race([stopped, given.promise]);
    } finally {
      clearTimeout(timer);
      closing.abort();
    }
  };
  const prepare = async (): Promise<void> => {
    session.defaultSession.flushStorageData();
    await stopServer();
    canQuit = true;
    letClose();
  };
  const quit = (): void => {
    quitting ??= prepare()
      .catch(log.error)
      .then(() => {
        canQuit = true;
        app.quit();
      });
  };

  app.on("before-quit", (event) => {
    if (canQuit) return;
    event.preventDefault();
    quit();
  });
  // held back, the session of the user would not end
  powerMonitor.on("shutdown", () => {
    canQuit = true;
    letClose();
    server.stop().catch(log.error);
  });
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, quit);
  }

  return {
    prepare,
    cancel: () => {
      canQuit = false;
    },
  };
};
