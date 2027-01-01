import { env } from "node:process";
import { appLogger } from "nightingale-app-console";
import { configPathOf } from "./config.ts";
import { startAppServer } from "./startAppServer.ts";

const logger = appLogger.child("server", "Server");

const defaultPort = 7450;

const readPort = (): number => {
  const raw = env.REVIEWFLOW_APP_PORT;
  if (raw === undefined || raw === "") return defaultPort;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`REVIEWFLOW_APP_PORT is not a port: ${raw}`);
  }
  return port;
};

const port = readPort();

try {
  const { url } = await startAppServer({
    port,
    allowDevOrigins: env.REVIEWFLOW_APP_DEV === "1",
  });
  logger.info("reviewflow app server listening", {
    url,
    configPath: configPathOf(),
  });
} catch (error) {
  logger.error("server failed", { error });
  process.exitCode = 1;
}
