import { homedir } from "node:os";
import { join } from "node:path";
import { app, utilityProcess } from "electron";
import { createAnalysisBroker } from "./analysisBroker.ts";
import { writeToLog } from "./log.ts";
import type { ListenAnswer } from "./port.ts";
import type { ServerCommand, ServerEvent } from "./serverProtocol.ts";

/** the server itself waits 30 s for the writes in flight. Not for git after them */
const closeTimeoutMs = 35_000;

export interface ServerProcess {
  /** a failed one may be called again */
  listen: (port: number) => Promise<ListenAnswer>;
  /** once the writes in flight are done */
  stop: () => Promise<void>;
  exited: Promise<void>;
}

export const startServerProcess = (
  environment: NodeJS.ProcessEnv,
  allowDevOrigins: boolean,
): ServerProcess => {
  const root = app.getAppPath();
  const entries = join(root, "build/server");
  const distDirectory = join(
    root,
    app.isPackaged ? "client" : "../app-expo/dist",
  );
  const child = utilityProcess.fork(join(entries, "entry.mjs"), [], {
    env: environment,
    cwd: homedir(),
    stdio: "pipe",
    serviceName: "reviewflow server",
  });
  const send = (command: ServerCommand): void => {
    child.postMessage(command);
  };
  const analysis = createAnalysisBroker({
    entry: join(entries, "analysisWorker.mjs"),
    environment,
    server: child,
    onExit: (id, code) => {
      send({ type: "analysisExited", id, code });
    },
  });
  for (const output of [child.stdout, child.stderr]) {
    output?.on("data", (data: Buffer) => {
      writeToLog(data.toString());
    });
  }

  const exited = new Promise<void>((resolve) => {
    child.once("exit", () => {
      analysis.killAll();
      resolve();
    });
  });
  let onClosed = (): void => {};
  let answerListen: ((answer: ListenAnswer) => void) | null = null;
  child.on("message", (event: ServerEvent) => {
    switch (event.type) {
      case "listening":
        answerListen?.({ url: event.url });
        break;
      case "failed":
        answerListen?.({ code: event.code, message: event.message });
        break;
      case "closed":
        onClosed();
        break;
      case "startAnalysis":
        analysis.start(event.id);
        break;
      case "killAnalysis":
        analysis.kill(event.id);
        break;
      // no default
    }
  });

  return {
    listen: async (port) => {
      const answered = new Promise<ListenAnswer>((resolve) => {
        answerListen = resolve;
      });
      send({ type: "start", port, distDirectory, allowDevOrigins });
      return Promise.race([
        answered,
        exited.then(() => ({
          code: null,
          message: "The server stopped as it started",
        })),
      ]);
    },
    stop: async () => {
      const timer = setTimeout(() => {
        if (child.pid !== undefined) process.kill(child.pid, "SIGKILL");
      }, closeTimeoutMs);
      onClosed = () => {
        clearTimeout(timer);
      };
      send({ type: "stop" });
      await exited;
      clearTimeout(timer);
    },
    exited,
  };
};
