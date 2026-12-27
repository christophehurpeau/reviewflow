import "varlock/auto-load";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  exitWithoutMongo,
  getRelayedStores,
  initErrorReporting,
  isStoreRelayDisabled,
  mongoInit,
} from "@reviewflow/core";
import cookieParser from "cookie-parser";
import Express from "express";
import { createWsServer } from "liwi-resources-websocket-server";
import { Logger } from "nightingale-logger";
import type { ResourcesContext } from "./ResourcesContext.ts";
import apiRouter from "./api/apiRouter.ts";
import appRouter from "./appRouter.ts";
import { getBotInternalUrl } from "./botApi.ts";
import {
  MAX_MESSAGE_BYTES,
  getConnectionLimits,
  getUpgradeIp,
  limitConnections,
} from "./resources/connectionLimits.ts";
import { closeEndedSessionSockets } from "./resources/endedSessionSockets.ts";
import { getAuthenticatedUser } from "./resources/getAuthenticatedUser.ts";
import { createResourcesServerService } from "./resources/index.ts";
import { createSlackUserTokensCheck } from "./resources/slackUserToken.ts";
import {
  createSubscriptionSlots,
  readSubscriptionLimits,
} from "./resources/subscriptionLimits.ts";
import { webappSecurityHeaders } from "./securityHeaders.ts";
import { connectBotStoreRelay } from "./storeRelay.ts";
import { warnOfUntrustedProxy } from "./warnOfUntrustedProxy.ts";

initErrorReporting({ service: "webapp-server" });

const logger = new Logger("reviewflow:webapp-server");

if (!process.env.REVIEWFLOW_NAME) process.env.REVIEWFLOW_NAME = "reviewflow";

const port = Number(process.env.PORT) || 3000;

/**
 * Resolved from the running bundle rather than the cwd: at runtime this file is
 * `packages/webapp-server/build/index-node.mjs`, next to the webapp package.
 */
const webappDistPath = fileURLToPath(
  new URL("../../webapp/dist", import.meta.url),
);

const internalApiSecret = process.env.INTERNAL_API_SECRET;
if (!internalApiSecret) {
  throw new Error("Missing env variable: INTERNAL_API_SECRET");
}

const mongoStores = mongoInit();
await exitWithoutMongo(mongoStores);
const resourcesContext: ResourcesContext = { mongoStores };
// one budget for the webapp's subscriptions and the api's streams
const subscriptionSlots = createSubscriptionSlots(readSubscriptionLimits());

const storeRelay = isStoreRelayDisabled()
  ? undefined
  : connectBotStoreRelay({
      botInternalUrl: getBotInternalUrl(),
      secret: internalApiSecret,
      stores: getRelayedStores(mongoStores),
    });

const expressApp = Express();

// behind the reverse proxy `req.ip` is the proxy's address: TRUST_PROXY takes
// express's values ("loopback", a subnet...) so the api records the caller's
// own ip on its tokens
if (process.env.TRUST_PROXY) {
  expressApp.set("trust proxy", process.env.TRUST_PROXY);
} else {
  expressApp.use(warnOfUntrustedProxy(logger));
}

expressApp.use(cookieParser());
expressApp.use("/app", appRouter(resourcesContext));
expressApp.use(
  "/api",
  apiRouter(resourcesContext, {
    getRelayState: () => storeRelay?.getState(),
    subscriptionSlots,
  }),
);

// The webapp is a single page app: static assets first, then everything that
// is not an api or oauth route falls back to its entry point.
expressApp.use(webappSecurityHeaders);
expressApp.use(Express.static(webappDistPath, { index: false }));
expressApp.get(/^(?!\/(?:api|app|ws)(?:\/|$)).*/, (req, res) => {
  res.sendFile(join(webappDistPath, "index.html"));
});

// express 5 also calls this back with the error of a failed listen (EADDRINUSE)
const server = expressApp.listen(port, (error?: Error) => {
  if (error) throw error;
  logger.info(`Webapp server is running at http://localhost:${port}`);
});

const checkSlackUserTokens = createSlackUserTokensCheck(mongoStores);

const wsServer = createWsServer(
  server,
  "/ws",
  createResourcesServerService(resourcesContext, subscriptionSlots),
  limitConnections({
    authenticate: async (request) => {
      const user = await getAuthenticatedUser(mongoStores, request);
      // when the user opens the app, so a revoked slack sign-in asks to sign in again
      if (user) {
        checkSlackUserTokens(user.id).catch((error: unknown) => {
          logger.error("Could not check the slack user tokens", { error });
        });
      }
      return user;
    },
    getIp: (request) => getUpgradeIp(expressApp, request),
    limits: getConnectionLimits(),
  }),
  // the landing page asks who is signed in: anonymous connections are accepted
  { maxPayload: MAX_MESSAGE_BYTES },
);

const endedSessionSockets = closeEndedSessionSockets(wsServer.wss, mongoStores);

const gracefulExit = function gracefulExit(): void {
  endedSessionSockets.stop();
  storeRelay?.close();
  wsServer.close();
  server.close();
  setTimeout(() => {
    mongoStores.connection.close().then(() => {
      // oxlint-disable-next-line unicorn/no-process-exit
      process.exit(0);
    });
  }, 200);
};

process.on("SIGINT", gracefulExit);
process.on("SIGTERM", gracefulExit);
