export type ListenAnswer =
  | { url: string }
  | { code: string | null; message: string };

export type PortChoice = "other" | "quit" | "retry";

export interface FindPortOptions {
  /** the one to use, and the only one offered in its place */
  ports: readonly [number, number];
  listen: (port: number) => Promise<ListenAnswer>;
  ask: (port: number, otherPort: number) => Promise<PortChoice>;
  wait: (ms: number) => Promise<void>;
}

/** `EACCES`: Windows reserves ranges of ports, for Hyper-V among others */
const takenCodes: ReadonlySet<string | null> = new Set([
  "EACCES",
  "EADDRINUSE",
]);
const retryEveryMs = 250;
/** the time an app being replaced takes to leave its port */
const retryCount = 12;

/** `REVIEWFLOW_APP_PORT` is the one `npx @reviewflow/app` reads too. */
export const readPort = (
  value: string | undefined,
  defaultPort: number,
): number => {
  if (value === undefined || value === "") return defaultPort;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65_534) {
    throw new Error(`REVIEWFLOW_APP_PORT is not a port: ${value}`);
  }
  return port;
};

/**
 * The address listened on, or null to quit. A port is never picked at random:
 * the drafts and settings of the page belong to its address.
 */
export const findPort = async ({
  ports,
  listen,
  ask,
  wait,
}: FindPortOptions): Promise<string | null> => {
  let [port, otherPort] = ports;
  for (;;) {
    let answer = await listen(port);
    for (
      let retries = 0;
      "code" in answer && takenCodes.has(answer.code) && retries < retryCount;
      retries += 1
    ) {
      await wait(retryEveryMs);
      answer = await listen(port);
    }
    if ("url" in answer) return answer.url;
    if (!takenCodes.has(answer.code)) throw new Error(answer.message);
    const choice = await ask(port, otherPort);
    if (choice === "quit") return null;
    if (choice === "other") [port, otherPort] = [otherPort, port];
  }
};
