import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import { processHeadChange } from "./actions/processHeadChange.ts";
import { createPullRequestHandler } from "./utils/createPullRequestHandler.ts";

export default function synchronize(app: Probot, appContext: AppContext): void {
  createPullRequestHandler(
    app,
    appContext,
    "pull_request.synchronize",

    (payload, context, repoContext) => {
      if (repoContext.shouldIgnore) return null;
      return payload.pull_request;
    },
    async (
      pullRequest,
      context,
      repoContext,
      reviewflowPrContext,
    ): Promise<void> => {
      if (!reviewflowPrContext) return;

      await processHeadChange({
        context,
        appContext,
        repoContext,
        reviewflowPrContext,
        pullRequest,
        push: { type: "push", author: context.payload.sender },
        previousSha: context.payload.before,
        pushedAt: new Date(),
      });
    },
  );
}
