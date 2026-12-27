import "varlock/auto-load";
import {
  exitWithoutMongo,
  getRelayedStores,
  initErrorReporting,
  isStoreRelayDisabled,
  migrateAccountLabels,
  migrateAccountOptions,
  migrateApproveOnLabelRules,
  migrateCodeConfigOptions,
  migratePrDefaultOptions,
  migratePrLintOptions,
  mongoInit,
} from "@reviewflow/core";
import Express from "express";
import { Logger } from "nightingale-logger";
import { createNodeMiddleware, createProbot } from "probot";
import type { AppContext } from "./context/AppContext.ts";
import { healthRouter } from "./healthRouter.ts";
import initApp from "./initApp.ts";
import internalApiRouter from "./internalApi.ts";
import { createLabelsSyncWorker } from "./labels-sync/createLabelsSyncWorker.ts";
import { createRepositoryImportWorker } from "./repository-import/createRepositoryImportWorker.ts";
import { createSlackHomeWorker } from "./slack/home.ts";
import { createStoreRelayServer } from "./storeRelay.ts";
import { checkWebappUrlConfig } from "./webappUrl.ts";
import { createWebhookBodyLimit } from "./webhookBodyLimit.ts";

// probot reports to Sentry itself from SENTRY_DSN, through its own logger
initErrorReporting({ service: "reviewflow", reportToSentry: false });

const logger = new Logger("reviewflow");

if (!process.env.REVIEWFLOW_NAME) process.env.REVIEWFLOW_NAME = "reviewflow";

checkWebappUrlConfig();

logger.info("Starting", { name: process.env.REVIEWFLOW_NAME });

const port = Number(process.env.PORT) || 3001;
const webhooksPath = "/api/github/webhooks";

// github must reach `port` from the internet, so the internal api gets its own
// listener bound to the loopback interface instead of sharing that exposure
const internalApiPort = Number(process.env.INTERNAL_API_PORT) || 3002;
const internalApiHost = process.env.INTERNAL_API_HOST || "127.0.0.1";

const mongoStores = mongoInit();
await exitWithoutMongo(mongoStores);

// before any event: an account context built earlier would read the default
// options of an account about to be migrated
await migrateAccountOptions(mongoStores);
await migrateApproveOnLabelRules(mongoStores);
await migrateAccountLabels(mongoStores);
await migratePrDefaultOptions(mongoStores);
await migrateCodeConfigOptions(mongoStores);
await migratePrLintOptions(mongoStores);

const expressApp = Express();

const probot = createProbot({
  env: process.env,
});

// probot builds its logger asynchronously: `probot.log` is typed as a Logger but
// is null until initialization resolves
await probot.ready();

const slackHome = createSlackHomeWorker(mongoStores, probot.log);
const labelsSyncWorker = createLabelsSyncWorker(probot, mongoStores);
const repositoryImportWorker = createRepositoryImportWorker(
  probot,
  mongoStores,
);
const appContext: AppContext = {
  mongoStores,
  slackHome,
  repositoryImports: repositoryImportWorker,
};

const middleware = await createNodeMiddleware(
  (probot) => {
    initApp(probot, appContext);
  },
  {
    webhooksPath,
    probot,
  },
);

expressApp.use(healthRouter(mongoStores));
expressApp.use(webhooksPath, createWebhookBodyLimit());
expressApp.use(middleware);

const internalApiApp = Express();
internalApiApp.use("/api/internal", internalApiRouter(probot, appContext));

// express 5 also calls these back with the error of a failed listen (EADDRINUSE)
const server = expressApp.listen(port, (error?: Error) => {
  if (error) throw error;
  logger.info(`Webhook server is running at http://localhost:${port}`);
  slackHome.scheduleUpdateAllOrgs((id) =>
    probot.auth(id).then((octokit) => octokit.rest),
  );
  repositoryImportWorker.start(appContext);
  labelsSyncWorker.start(appContext);
});

const internalApiServer = internalApiApp.listen(
  internalApiPort,
  internalApiHost,
  (error?: Error) => {
    if (error) throw error;
    logger.info(
      `Internal api is running at http://${internalApiHost}:${internalApiPort}`,
    );
  },
);

// `internalApiRouter` has already thrown when the secret is missing
const storeRelayServer = isStoreRelayDisabled()
  ? undefined
  : createStoreRelayServer({
      server: internalApiServer,
      stores: getRelayedStores(mongoStores),
      secret: process.env.INTERNAL_API_SECRET!,
    });

// In development github cannot reach this machine, so smee replays the
// webhooks onto the same route the production deliveries hit.
const smeeClient = process.env.WEBHOOK_PROXY_URL
  ? await import("smee-client").then(
      ({ default: SmeeClient }) =>
        new SmeeClient({
          source: process.env.WEBHOOK_PROXY_URL!,
          target: `http://localhost:${port}${webhooksPath}`,
          logger: console,
        }),
    )
  : undefined;

await smeeClient?.start();

const gracefulExit = function gracefulExit(): void {
  smeeClient?.stop().catch(console.error);
  repositoryImportWorker.stop();
  labelsSyncWorker.stop();
  server.close();
  storeRelayServer?.close();
  internalApiServer.close();
  setTimeout(() => {
    mongoStores.connection.close().then(() => {
      // oxlint-disable-next-line unicorn/no-process-exit
      process.exit(0);
    });
  }, 200);
};

process.on("SIGINT", gracefulExit);
process.on("SIGTERM", gracefulExit);
