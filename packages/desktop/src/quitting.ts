import { app, powerMonitor, session } from "electron";
import type { AppServer } from "./appServer.ts";
import { log } from "./log.ts";
import type { MainWindow } from "./mainWindow.ts";
import type { QuitSequence } from "./quitSequence.ts";
import { createQuitSequence } from "./quitSequence.ts";

/** most servers stop before it: nothing is shown then */
const sayAfterMs = 1000;

/** Quitting waits for what is being written to GitHub or to a checkout. */
export const setUpQuitting = (
  server: AppServer,
  { window, letClose, ask, hasUnsavedEdits, askToLeave }: MainWindow,
): QuitSequence => {
  const flushStorage = (): void => {
    session.defaultSession.flushStorageData();
  };
  /** until the writes are done, or the user no longer waits for them */
  const stopServer = async (): Promise<void> => {
    const stopped = server.stop();
    const closing = new AbortController();
    const given = Promise.withResolvers<null>();
    const timer = setTimeout(() => {
      ask({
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

  const sequence = createQuitSequence(
    {
      hasUnsavedEdits,
      askToLeave,
      flushStorage,
      stopServer,
      letClose,
      quit: () => {
        app.quit();
      },
    },
    log.error,
  );
  app.on("before-quit", (event) => {
    if (sequence.canQuit()) return;
    event.preventDefault();
    sequence.request().catch(log.error);
  });
  // held back, the session of the user would not end
  powerMonitor.on("shutdown", sequence.endSession);
  // Windows ends the app without a `before-quit`
  window.on("query-session-end", flushStorage);
  window.on("session-end", () => {
    sequence.endSession();
    server.stop().catch(log.error);
  });
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, sequence.requestWithoutQuestion);
  }
  return sequence;
};
