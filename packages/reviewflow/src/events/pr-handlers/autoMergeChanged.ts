import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import { checkIfIsThisBot } from "../../utils/github/isBotUser.ts";
import {
  checkIsAutoMergeEnabledByThisBot,
  disableGithubAutoMergeMutation,
} from "../../utils/github/pullRequest/autoMerge.ts";
import { mergeOrEnableGithubAutoMerge } from "./actions/enableGithubAutoMerge.ts";
import { updatePrCommentBodyOptions } from "./actions/updatePrCommentBody.ts";
import hasLabelInPR from "./actions/utils/labels/hasLabelInPR.ts";
import {
  recordAutoMergeRequest,
  setAutoMergeRequestedBy,
} from "./actions/utils/mergeBy.ts";
import { syncLabels } from "./actions/utils/syncLabel.ts";
import { createPullRequestHandler } from "./utils/createPullRequestHandler.ts";
import { fetchPr } from "./utils/fetchPr.ts";

export default function autoMergeChangedHandler(
  app: Probot,
  appContext: AppContext,
): void {
  createPullRequestHandler(
    app,
    appContext,
    "pull_request.auto_merge_enabled",
    (payload, context, repoContext) => {
      if (repoContext.shouldIgnore) return null;

      if (checkIfIsThisBot(payload.sender)) {
        // ignore from this bot
        return null;
      }

      return payload.pull_request;
    },
    async (pullRequest, context, repoContext, reviewflowPrContext) => {
      const autoMergeLabel = repoContext.labels["merge/automerge"];

      if (reviewflowPrContext) {
        await recordAutoMergeRequest({
          repoContext,
          reviewflowPr: reviewflowPrContext.reviewflowPr,
          sender: context.payload.sender,
          baseRef: pullRequest.base.ref,
        });
        await updatePrCommentBodyOptions(
          pullRequest,
          context,
          repoContext,
          reviewflowPrContext,
          {
            autoMerge: true,
            // the label can be added right before the auto-merge, whose commit
            // message has `[skip ci]`: its own event may not be handled yet
            ...(hasLabelInPR(
              pullRequest.labels,
              repoContext.labels["merge/skip-ci"],
            )
              ? { autoMergeWithSkipCi: true }
              : {}),
          },
        );
      }

      // the label is mirrored before the merge decision, which can remove it
      await syncLabels(
        pullRequest,
        context,
        [
          {
            shouldHaveLabel: true,
            label: autoMergeLabel,
          },
        ],
        reviewflowPrContext
          ? { appContext, reviewflowPr: reviewflowPrContext.reviewflowPr }
          : undefined,
      );

      if (reviewflowPrContext) {
        await mergeOrEnableGithubAutoMerge(
          pullRequest,
          context,
          repoContext,
          reviewflowPrContext,
          context.payload.sender,
          true,
        );
      }
    },
  );
  createPullRequestHandler(
    app,
    appContext,
    "pull_request.auto_merge_disabled",
    (payload, context, repoContext) => {
      if (repoContext.shouldIgnore) return null;

      if (checkIfIsThisBot(payload.sender)) {
        // ignore from this bot
        return null;
      }

      return payload.pull_request;
    },
    async (pullRequest, context, repoContext, reviewflowPrContext) => {
      const autoMergeLabel = repoContext.labels["merge/automerge"];

      await Promise.all([
        // oxlint-disable-next-line typescript/await-thenable
        reviewflowPrContext &&
          (await updatePrCommentBodyOptions(
            pullRequest,
            context,
            repoContext,
            reviewflowPrContext,
            {
              autoMerge: false,
            },
          )),
        reviewflowPrContext &&
          setAutoMergeRequestedBy({
            appContext,
            reviewflowPr: reviewflowPrContext.reviewflowPr,
            requestedBy: null,
          }),
        syncLabels(
          pullRequest,
          context,
          [
            {
              shouldHaveLabel: false,
              label: autoMergeLabel,
            },
          ],
          reviewflowPrContext
            ? { appContext, reviewflowPr: reviewflowPrContext.reviewflowPr }
            : undefined,
        ),
      ]);

      // an event handled before this one, which saw the label still there, may
      // have enabled auto-merge again
      const updatedPr = await fetchPr(context, pullRequest.number);
      if (checkIsAutoMergeEnabledByThisBot(updatedPr)) {
        await disableGithubAutoMergeMutation(context, {
          pullRequestId: updatedPr.node_id,
        });
      }
    },
  );
}
