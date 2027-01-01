import { startAppServer } from "@reviewflow/app/startAppServer";
import type {
  RunningAppServer,
  StartAppServerOptions,
} from "@reviewflow/app/startAppServer";
import {
  setAnalysisProcessStarter,
  uninterruptibleGitSettled,
} from "@reviewflow/sdk/git";
import type { ServerCommand, ServerEvent } from "../serverProtocol.ts";
import { createAnalysisClient } from "./analysisClient.ts";
import { stopServer } from "./stopServer.ts";

/**
 * The app server, in a utility process: its synchronous reads would freeze the
 * windows from the main one.
 */
const { parentPort } = process;

const tell = (event: ServerEvent): void => {
  parentPort.postMessage(event);
};

const analysis = createAnalysisClient((type, id) => {
  tell({ type, id });
});
setAnalysisProcessStarter(analysis.start);

let server: RunningAppServer | null = null;

const start = async (options: StartAppServerOptions): Promise<void> => {
  try {
    server = await startAppServer(options);
    tell({ type: "listening", url: server.url });
  } catch (error) {
    const { code } = error as { code?: unknown };
    tell({
      type: "failed",
      code: typeof code === "string" ? code : null,
      message: error instanceof Error ? error.message : String(error),
    });
  }
};

const stop = async (): Promise<void> => {
  try {
    await stopServer({
      close: async () => server?.close(),
      gitSettled: uninterruptibleGitSettled,
      platform: process.platform,
      onClosed: () => {
        tell({ type: "closed" });
      },
    });
  } finally {
    // oxlint-disable-next-line unicorn/no-process-exit -- it waits for commands forever
    process.exit();
  }
};

parentPort.on("message", ({ data, ports }) => {
  const command = data as ServerCommand;
  switch (command.type) {
    case "start": {
      const { port, distDirectory, allowDevOrigins } = command;
      start({ port, distDirectory, allowDevOrigins }).catch(console.error);
      break;
    }
    case "stop":
      stop().catch(console.error);
      break;
    case "analysisStarted":
      if (ports[0]) analysis.connect(command.id, ports[0]);
      break;
    case "analysisExited":
      analysis.exited(command.id, command.code);
      break;
    // no default
  }
});
