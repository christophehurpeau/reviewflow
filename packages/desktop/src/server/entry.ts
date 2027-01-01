import { startAppServer } from "@reviewflow/app/startAppServer";
import type { RunningAppServer } from "@reviewflow/app/startAppServer";
import { setAnalysisProcessStarter } from "@reviewflow/sdk/git";
import type { ServerCommand, ServerEvent } from "../serverProtocol.ts";
import { createAnalysisClient } from "./analysisClient.ts";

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

const start = async (port: number, distDirectory: string): Promise<void> => {
  try {
    server = await startAppServer({ port, distDirectory });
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
    await server?.close();
  } finally {
    // oxlint-disable-next-line unicorn/no-process-exit -- it waits for commands forever
    process.exit();
  }
};

parentPort.on("message", ({ data, ports }) => {
  const command = data as ServerCommand;
  switch (command.type) {
    case "start":
      start(command.port, command.distDirectory).catch(console.error);
      break;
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
