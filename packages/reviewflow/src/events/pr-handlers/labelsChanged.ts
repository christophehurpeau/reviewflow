import { matchesAnyNamePattern } from "@reviewflow/modules";
import type { Probot } from "probot";
import type { AppContext } from "../../context/AppContext.ts";
import type { LabelResponse } from "../../context/initRepoLabels.ts";
import { toLabelResponse } from "../../context/initRepoLabels.ts";
import { readHasWriteAccess } from "../../utils/github/pullRequest/countedApprovals.ts";
import type { ProbotEvent } from "../probot-types.ts";
import { disableGithubAutoMerge } from "./actions/enableGithubAutoMerge.ts";
import { readMissingChecks } from "./actions/readMissingChecks.ts";
import { syncAutoApproval } from "./actions/syncAutoApproval.ts";
import { tryToAutomerge } from "./actions/tryToAutomerge.ts";
import { updateBranch } from "./actions/updateBranch.ts";
import { syncAutoMergeCommitMessage } from "./actions/updatePr.ts";
import { updatePrCommentBodyOptions } from "./actions/updatePrCommentBody.ts";
import { updateStatusCheckFromStepsState } from "./actions/updateStatusCheckFromStepsState.ts";
import { isApproveOnLabel } from "./actions/utils/autoApproveLabel.ts";
import { getSquashCoAuthors } from "./actions/utils/commitCoAuthors.ts";
import { createCommentOrLog } from "./actions/utils/createCommentOrLog.ts";
import hasLabelInPR from "./actions/utils/labels/hasLabelInPR.ts";
import { updateReviewflowPrLabels } from "./actions/utils/labels/reviewflowPrLabels.ts";
import {
  recordAutoMergeRequest,
  setAutoMergeRequestedBy,
} from "./actions/utils/mergeBy.ts";
import { calcStepsState } from "./actions/utils/steps/calcStepsState.ts";
import { removeLabel } from "./actions/utils/syncLabel.ts";
import type { PullRequestLabels } from "./utils/PullRequestData.ts";
import { createPullRequestHandler } from "./utils/createPullRequestHandler.ts";
import { fetchPr } from "./utils/fetchPr.ts";

const isFromRenovate = (
  payload: ProbotEvent<
    "pull_request.labeled" | "pull_request.unlabeled"
  >["payload"],
): boolean => {
  const sender = payload.sender;
  return (
    sender.type === "Bot" &&
    sender.login === "renovate[bot]" &&
    payload.pull_request.head.ref.startsWith("renovate/")
  );
};

export default function labelsChanged(
  app: Probot,
  appContext: AppContext,
): void {
  createPullRequestHandler(
    app,
    appContext,
    ["pull_request.labeled", "pull_request.unlabeled"],
    (payload, context, repoContext) => {
      if (repoContext.shouldIgnore) return null;

      if (
        payload.sender.type === "Bot" &&
        !isFromRenovate(payload) &&
        !isApproveOnLabel({
          approveOnLabel: repoContext.options.approveOnLabel,
          labelName: payload.label?.name,
          repositoryId: repoContext.repoEmbed.id,
        })
      ) {
        return null;
      }

      return payload.pull_request;
    },
    async (pullRequest, context, repoContext, reviewflowPrContext) => {
      if (reviewflowPrContext === null) return;

      if (
        isApproveOnLabel({
          approveOnLabel: repoContext.options.approveOnLabel,
          labelName: context.payload.label?.name,
          repositoryId: repoContext.repoEmbed.id,
        })
      ) {
        await syncAutoApproval({
          pullRequest,
          context,
          repoContext,
          appContext,
          reviewflowPrContext,
          canStartApproving: context.payload.action === "labeled",
        });
        return;
      }

      const fromRenovate = isFromRenovate(context.payload);
      const updatedPr = await fetchPr(context, pullRequest.number);
      const persistLabels = {
        appContext,
        reviewflowPr: reviewflowPrContext.reviewflowPr,
      };

      const addLabels = async (
        labelNames: string[],
      ): Promise<LabelResponse[]> => {
        const { data } = await context.octokit.rest.issues.addLabels(
          context.repo({
            issue_number: pullRequest.number,
            labels: labelNames,
          }),
        );
        const labels = data.map(toLabelResponse);
        await updateReviewflowPrLabels({ ...persistLabels, labels });
        return labels;
      };

      await readMissingChecks({
        pullRequest: updatedPr,
        context,
        appContext,
        reviewflowPrContext,
      });

      const updateBranchLabel = repoContext.labels["merge/update-branch"];
      const autoMergeLabel = repoContext.labels["merge/automerge"];
      const autoMergeSkipCiLabel = repoContext.labels["merge/skip-ci"];
      const bypassProgressLabel = repoContext.labels["merge/bypass-progress"];

      const label = context.payload.label!;
      let successful = true;
      let isOptionChecked = context.payload.action === "labeled";

      const syncCommitMessage = (): Promise<void> =>
        syncAutoMergeCommitMessage({
          appContext,
          pullRequest: updatedPr,
          reviewflowPr: reviewflowPrContext.reviewflowPr,
          commentBody: reviewflowPrContext.commentBody,
          defaultOptions: repoContext.options.prDefaultOptions,
          coAuthors: getSquashCoAuthors({
            repoContext,
            pullRequestAuthor: updatedPr.user,
            reviewflowPr: reviewflowPrContext.reviewflowPr,
          }),
        });

      if (fromRenovate) {
        const autoApproveLabel = repoContext.labels["review/auto-approve"];

        if (context.payload.action === "labeled") {
          if (label.id === autoApproveLabel?.id) {
            await syncAutoApproval({
              pullRequest: updatedPr,
              context,
              repoContext,
              appContext,
              reviewflowPrContext,
              canStartApproving: true,
            });

            let labels: PullRequestLabels = updatedPr.labels;
            const autoMergeWithSkipCi =
              autoMergeSkipCiLabel &&
              repoContext.options.autoMergeRenovateWithSkipCi;
            if (autoMergeWithSkipCi) {
              labels = await addLabels([autoMergeSkipCiLabel.name]);
            }

            const stepsState = calcStepsState({
              pullRequest: updatedPr,
              repoContext,
              reviewflowPrContext,
            });

            await Promise.all([
              updateStatusCheckFromStepsState(
                stepsState,
                updatedPr,
                context,
                repoContext,
                appContext,
                reviewflowPrContext,
                labels,
              ),

              updatePrCommentBodyOptions(
                pullRequest,
                context,
                repoContext,
                reviewflowPrContext,
                {
                  autoMergeWithSkipCi,
                  // force label to avoid racing events (when both events are sent in the same time, reviewflow treats them one by one but the second event wont have its body updated)
                  autoMerge: hasLabelInPR(labels, autoMergeLabel)
                    ? true
                    : repoContext.options.prDefaultOptions.autoMerge,
                },
              ),
            ]);
            await syncCommitMessage();
            // }
          } else if (label.id === autoMergeLabel?.id) {
            await updatePrCommentBodyOptions(
              pullRequest,
              context,
              repoContext,
              reviewflowPrContext,
              {
                autoMerge: true,
                // force label to avoid racing events (when both events are sent in the same time, reviewflow treats them one by one but the second event wont have its body updated)
                // Note: si c'est renovate qui ajoute le label autoMerge, le label codeApprovedLabel n'aurait pu etre ajouté que par renovate également (on est a quelques secondes de l'ouverture de la pr par renovate)
                autoMergeWithSkipCi: hasLabelInPR(
                  pullRequest.labels,
                  autoMergeSkipCiLabel,
                )
                  ? true
                  : repoContext.options.prDefaultOptions.autoMergeWithSkipCi,
              },
            );
            await syncCommitMessage();

            const stepsState = calcStepsState({
              repoContext,
              pullRequest: updatedPr,
              reviewflowPrContext,
            });

            await updateStatusCheckFromStepsState(
              stepsState,
              updatedPr,
              context,
              repoContext,
              appContext,
              reviewflowPrContext,
            );

            await tryToAutomerge({
              pullRequest: updatedPr,
              repoContext,
              context,
              reviewflowPrContext,
              stepsState,
            });
            return;
          }
        } else if (label.id === autoApproveLabel?.id) {
          await syncAutoApproval({
            pullRequest: updatedPr,
            context,
            repoContext,
            appContext,
            reviewflowPrContext,
          });
        }
        return;
      }

      const isMergeLabel = [
        updateBranchLabel,
        autoMergeLabel,
        autoMergeSkipCiLabel,
        bypassProgressLabel,
      ].some((mergeLabel) => mergeLabel?.id === label.id);
      if (
        isMergeLabel &&
        context.payload.action === "labeled" &&
        !(await readHasWriteAccess(context, context.payload.sender.login))
      ) {
        const labels = await removeLabel(
          context,
          pullRequest,
          label,
          persistLabels,
        );
        // another event may have counted the label meanwhile
        await updateStatusCheckFromStepsState(
          calcStepsState({
            repoContext,
            pullRequest: updatedPr,
            reviewflowPrContext,
          }),
          updatedPr,
          context,
          repoContext,
          appContext,
          reviewflowPrContext,
          labels,
        );
        await createCommentOrLog(context, {
          pullRequestNumber: pullRequest.number,
          body: `@${context.payload.sender.login} The label \`${label.name}\` was removed: adding it takes write access to this repository.`,
        });
        return;
      }

      if (repoContext.protectedLabelIds.includes(label.id)) {
        if (context.payload.action === "labeled") {
          await removeLabel(context, pullRequest, label, persistLabels);
        } else {
          await addLabels([label.name]);
        }
        return;
      }

      if (label.id === bypassProgressLabel?.id) {
        if (
          context.payload.action === "labeled" &&
          matchesAnyNamePattern(
            repoContext.options.disableBypassMergeFor,
            repoContext.repoEmbed.name,
          )
        ) {
          await removeLabel(context, pullRequest, label, persistLabels);
        }
      }

      const stepsState = calcStepsState({
        repoContext,
        pullRequest: updatedPr,
        reviewflowPrContext,
      });

      await updateStatusCheckFromStepsState(
        stepsState,
        updatedPr,
        context,
        repoContext,
        appContext,
        reviewflowPrContext,
      );

      if (label.id === repoContext.labels["review/auto-approve"]?.id) {
        await syncAutoApproval({
          pullRequest: updatedPr,
          context,
          repoContext,
          appContext,
          reviewflowPrContext,
        });
      }

      // not an else if
      if (label.id === autoMergeLabel?.id) {
        if (context.payload.action === "labeled") {
          await recordAutoMergeRequest({
            repoContext,
            reviewflowPr: reviewflowPrContext.reviewflowPr,
            sender: context.payload.sender,
            baseRef: pullRequest.base.ref,
          });

          const { didFailedToEnableAutoMerge, wasRefused } =
            await tryToAutomerge({
              pullRequest: updatedPr,
              context,
              repoContext,
              reviewflowPrContext,
              stepsState,
            });

          // if not successful, remove label
          if (didFailedToEnableAutoMerge) {
            isOptionChecked = false;
            await removeLabel(context, pullRequest, label, persistLabels);
            await setAutoMergeRequestedBy({
              ...persistLabels,
              requestedBy: null,
            });
          }
          if (wasRefused) successful = false;
        } else {
          if (repoContext.settings.allowAutoMerge) {
            successful = await disableGithubAutoMerge(
              pullRequest,
              context,
              repoContext,
              reviewflowPrContext,
              context.payload.sender.login,
            );
            // if not successful, add label back
            if (!successful) {
              await addLabels([label.name]);
            }
          }
          if (successful) {
            await setAutoMergeRequestedBy({
              ...persistLabels,
              requestedBy: null,
            });
          }
        }
      }

      if (label.id === updateBranchLabel?.id) {
        if (context.payload.action === "labeled") {
          await updateBranch({
            pullRequest: updatedPr,
            context,
            ...persistLabels,
            requester: context.payload.sender,
          });
          await removeLabel(context, pullRequest, label, persistLabels);
        }
      }

      if (successful) {
        const option = (() => {
          if (label.id === autoMergeLabel?.id) {
            return "autoMerge";
          }
          if (label.id === autoMergeSkipCiLabel?.id) {
            return "autoMergeWithSkipCi";
          }
          return null;
        })();

        if (option) {
          await updatePrCommentBodyOptions(
            pullRequest,
            context,
            repoContext,
            reviewflowPrContext,
            {
              [option]: isOptionChecked,
            },
          );
          await syncCommitMessage();
        }
      }
    },
  );
}
