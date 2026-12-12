import { Router } from "express";
import type { ResourcesContext } from "./ResourcesContext.ts";
import auth from "./app/auth.ts";
import legacyRedirects from "./app/legacy-redirects.ts";
import slackConnect from "./app/slack-connect.ts";
import vscodeAuth from "./app/vscode-auth.ts";

/**
 * Only the oauth redirect flows are served here, plus the redirects from the
 * paths the screens used to be served on: every screen lives in the webapp and
 * reads its data through the liwi resources websocket.
 */
export default function appRouter({ mongoStores }: ResourcesContext): Router {
  const router = Router();
  auth(router, mongoStores);
  vscodeAuth(router, mongoStores);
  slackConnect(router, mongoStores);
  legacyRedirects(router, mongoStores);
  return router;
}
