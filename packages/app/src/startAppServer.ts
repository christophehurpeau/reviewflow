import { resolve } from "node:path";
import { stopRunningClones } from "./clone.ts";
import { configPathOf } from "./config.ts";
import { createGhTransport } from "./githubTransport.ts";
import { operations } from "./operations.ts";
import { createReviewflowService } from "./reviewflowService.ts";
import type { RunningAppServer } from "./server.ts";
import { serveApp } from "./server.ts";
import { defaultDistDirectory } from "./static.ts";

export type { RunningAppServer } from "./server.ts";

export interface StartAppServerOptions {
  /** 0 picks a free one */
  port: number;
  /** the web export to serve; the packaged one unless set */
  distDirectory?: string;
  /** trust the expo dev server's origins */
  allowDevOrigins?: boolean;
}

/**
 * The app's server on 127.0.0.1, its config under `REVIEWFLOW_APP_HOME`.
 * Rejects with the listen error, its `code` included (`EADDRINUSE`).
 */
export const startAppServer = ({
  port,
  distDirectory = defaultDistDirectory,
  allowDevOrigins = false,
}: StartAppServerOptions): Promise<RunningAppServer> =>
  serveApp({
    port,
    transport: createGhTransport(),
    operations,
    configPath: configPathOf(),
    reviewflow: createReviewflowService(),
    distDirectory: resolve(distDirectory),
    allowDevOrigins,
    stopWrites: stopRunningClones,
  });
