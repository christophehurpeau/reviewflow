import { setTimeout as sleep } from "node:timers/promises";
import { showLogs } from "./applicationMenu.ts";
import { log } from "./log.ts";
import type { MainWindow } from "./mainWindow.ts";
import type { PortChoice } from "./port.ts";
import { findPort } from "./port.ts";
import type { ServerProcess } from "./serverProcess.ts";
import { startServerProcess } from "./serverProcess.ts";
import { readShellEnvironment } from "./shellEnvironment.ts";

export interface AppServer {
  /** the address of the page, null while there is no server */
  url: () => string | null;
  /** opens the page once it answers. Its failures are shown, never thrown */
  start: () => Promise<void>;
  /** once the writes in flight are done */
  stop: () => Promise<void>;
}

export interface AppServerOptions {
  /** the one to use, and the one offered in its place */
  ports: [number, number];
  mainWindow: MainWindow;
  /** opened in place of the page the server has */
  devUrl: string | null;
  /** false when the user stays after all */
  quit: () => Promise<boolean>;
}

/** The server and its page: starts it, and says when it stops. */
export const createAppServer = ({
  ports,
  mainWindow: { open, ask },
  devUrl,
  quit,
}: AppServerOptions): AppServer => {
  let running: ServerProcess | null = null;
  let url: string | null = null;
  let isStopping = false;
  let stopping: Promise<void> | null = null;
  let environment: Promise<NodeJS.ProcessEnv> | null = null;

  const askPort = async (
    port: number,
    otherPort: number,
  ): Promise<PortChoice> => {
    const choices = ["retry", "other", "quit"] as const;
    const response = await ask({
      type: "warning",
      message: `Port ${String(port)} is already in use`,
      detail: `Another reviewflow may be running, for example npx @reviewflow/app in a terminal. Quit it, then try again.\n\nDrafts and settings are kept per port: on port ${String(otherPort)} you do not find the ones you have here.`,
      buttons: ["Try Again", `Use Port ${String(otherPort)}`, "Quit"],
      defaultId: 0,
      cancelId: 2,
    });
    return choices[response] ?? "quit";
  };

  /** the server stopped by itself */
  let onCrash = (): Promise<void> => Promise.resolve();

  /** the address, or null to quit */
  const listen = async (): Promise<string | null> => {
    environment ??= readShellEnvironment();
    const read = await environment;
    if (isStopping) return null;
    const started = startServerProcess(read, devUrl !== null);
    running = started;
    const opened = await findPort({
      ports,
      listen: started.listen,
      ask: askPort,
      wait: (ms) => sleep(ms),
    });
    if (opened === null) return null;
    log.info(`Listening on ${opened}`);
    // the page kept its place in this port: the next start takes the same
    const port = Number(new URL(opened).port);
    if (port === ports[1]) ports.reverse();
    started.exited
      .then(() => (running === started && !isStopping ? onCrash() : null))
      .catch(log.error);
    return devUrl ?? opened;
  };

  /** false once the app quits: staying comes back to the question */
  const askAgain = async (
    message: string,
    detail: string,
    button: string,
  ): Promise<boolean> => {
    for (;;) {
      const response = await ask({
        type: "error",
        message,
        detail,
        buttons: [button, "Show Logs", "Quit"],
        defaultId: 0,
        cancelId: 2,
      });
      if (response === 0) return true;
      if (response === 1) showLogs();
      else if (isStopping || (await quit())) return false;
    }
  };

  const start = async (): Promise<void> => {
    for (;;) {
      try {
        url = await listen();
        if (isStopping) return;
        if (url !== null) {
          open(url);
          return;
        }
        if (await quit()) return;
        await running?.stop();
      } catch (error) {
        if (isStopping) return;
        log.error("The server did not start", error);
        await running?.stop();
        running = null;
        const restarts = await askAgain(
          "reviewflow could not start",
          error instanceof Error ? error.message : String(error),
          "Try Again",
        );
        if (isStopping || !restarts) return;
      }
    }
  };

  onCrash = async () => {
    log.error("The server stopped");
    running = null;
    url = null;
    const restarts = await askAgain(
      "The reviewflow server stopped",
      "What was being sent to GitHub may not have arrived. Comments and reviews being written are kept.",
      "Restart Server",
    );
    // the page stays as it is, with the edits which are not saved
    if (restarts && !isStopping) await start();
  };

  return {
    url: () => url,
    start: () => {
      isStopping = false;
      stopping = null;
      return start();
    },
    stop: () => {
      isStopping = true;
      url = null;
      // asked twice, the second one waits for the same writes
      stopping ??= running?.stop() ?? Promise.resolve();
      running = null;
      return stopping;
    },
  };
};
