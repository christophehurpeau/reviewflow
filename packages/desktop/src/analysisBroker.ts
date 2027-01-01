import type { UtilityProcess } from "electron";
import { MessageChannelMain, utilityProcess } from "electron";
import type { ServerCommand } from "./serverProtocol.ts";

export interface AnalysisBroker {
  start: (id: number) => void;
  kill: (id: number) => void;
  killAll: () => void;
}

export interface AnalysisBrokerOptions {
  entry: string;
  environment: NodeJS.ProcessEnv;
  /** the one which asks for them */
  server: UtilityProcess;
  onExit: (id: number, code: number) => void;
}

/** `UtilityProcess.kill` only sends a SIGTERM, which a parse does not hear. */
const killAtOnce = ({ pid }: UtilityProcess): void => {
  if (pid === undefined) return;
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // it ended in the meantime
  }
};

/**
 * Starts the processes which parse for the server: a utility process can start
 * none, and the app refuses to run as node (`runAsNode` in electron-builder.yml).
 */
export const createAnalysisBroker = ({
  entry,
  environment,
  server,
  onExit,
}: AnalysisBrokerOptions): AnalysisBroker => {
  const children = new Map<number, UtilityProcess>();
  const killed = new Set<number>();

  const kill = (id: number): void => {
    const child = children.get(id);
    if (!child) return;
    killed.add(id);
    killAtOnce(child);
  };

  return {
    start: (id) => {
      const child = utilityProcess.fork(entry, [], {
        env: environment,
        stdio: "ignore",
        serviceName: "reviewflow analysis",
      });
      children.set(id, child);
      child.once("spawn", () => {
        // asked before it had a pid
        if (killed.has(id)) killAtOnce(child);
      });
      child.once("exit", (code) => {
        children.delete(id);
        killed.delete(id);
        onExit(id, code);
      });
      const { port1, port2 } = new MessageChannelMain();
      child.postMessage(null, [port1]);
      const started: ServerCommand = { type: "analysisStarted", id };
      server.postMessage(started, [port2]);
    },
    kill,
    killAll: () => {
      for (const id of children.keys()) kill(id);
    },
  };
};
