import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext.ts";
import type { ProbotEvent } from "../../probot-types.ts";
import type { PullRequestWithDecentData } from "../utils/PullRequestData.ts";
import { createCommentOnce } from "../utils/createCommentOnce.ts";
import type { ReviewflowPrContext } from "../utils/createPullRequestContext.ts";
import { updatePrCommentBodyOptions } from "./updatePrCommentBody.ts";
import { setAutoMergeRequestedBy } from "./utils/mergeBy.ts";
import { removeLabel } from "./utils/syncLabel.ts";

/**
 * Why reviewflow does not merge for someone whose setting is to merge their
 * pull requests themselves:
 * - `requested`: they added the automerge label or checked the box
 * - `auto-merge-not-conforming`: the auto-merge they enabled has another
 *   commit message, and reviewflow cannot enable it again in their name
 * - `approved`: they approved a pull request opened by a bot
 */
export type MergeBySelfRefusal =
  | "approved"
  | "auto-merge-not-conforming"
  | "requested";

const refusalMarkers: Record<MergeBySelfRefusal, string> = {
  requested: "<!-- reviewflow-merge-by-self-requested -->",
  "auto-merge-not-conforming":
    "<!-- reviewflow-merge-by-self-auto-merge-not-conforming -->",
  approved: "<!-- reviewflow-merge-by-self-approved -->",
};

const settingName = '"Always merged by me"';

const refusalReasons: Record<MergeBySelfRefusal, string> = {
  requested: `the merge setting that applies to you here is ${settingName}, so reviewflow does not merge this pull request in its name: the automerge label was removed.`,
  "auto-merge-not-conforming": `auto-merge was disabled: its commit message is not the one reviewflow expects, and the merge setting that applies to you here is ${settingName}, so reviewflow cannot enable it again in its name.`,
  approved: `the merge setting that applies to you here is ${settingName}, so reviewflow does not merge this pull request you approved in its name.`,
};

const nextSteps: Record<MergeBySelfRefusal, string> = {
  requested:
    "Merge it yourself with this squash commit message, or enable auto-merge from your reviewflow app.",
  "auto-merge-not-conforming":
    "Merge it yourself with this squash commit message, or enable auto-merge again from your reviewflow app.",
  approved:
    "Merge it yourself with this squash commit message, or enable auto-merge from your reviewflow app.",
};

const toCodeBlock = (text: string): string => `\`\`\`\n${text}\n\`\`\``;

const createRefusalBody = (
  refusal: MergeBySelfRefusal,
  login: string,
  [commitHeadline, commitBody]: [string, string],
): string =>
  [
    `@${login} ${refusalReasons[refusal]}`,
    nextSteps[refusal],
    `Commit title:\n${toCodeBlock(commitHeadline)}`,
    ...(commitBody ? [`Commit body:\n${toCodeBlock(commitBody)}`] : []),
  ].join("\n\n");

interface RefuseAutoMergeRequestOptions<
  EventName extends EventsWithRepository,
> {
  pullRequest: PullRequestWithDecentData;
  context: ProbotEvent<EventName>;
  repoContext: RepoContext;
  reviewflowPrContext: ReviewflowPrContext;
  refusal: MergeBySelfRefusal;
  /** who the comment is for: the requester, the auto-merge enabler or the approver */
  login: string;
  commitMessage: [string, string];
  /**
   * The automerge label of a bot pull request was added by reviewflow, and
   * another approver can still enable auto-merge from their app: it stays.
   */
  shouldKeepRequest: boolean;
}

export const refuseAutoMergeRequest = async <
  EventName extends EventsWithRepository,
>({
  pullRequest,
  context,
  repoContext,
  reviewflowPrContext,
  refusal,
  login,
  commitMessage,
  shouldKeepRequest,
}: RefuseAutoMergeRequestOptions<EventName>): Promise<void> => {
  const autoMergeLabel = repoContext.labels["merge/automerge"];

  if (!shouldKeepRequest) {
    const { appContext } = repoContext;
    const { reviewflowPr } = reviewflowPrContext;
    if (autoMergeLabel) {
      await removeLabel(context, pullRequest, autoMergeLabel, {
        appContext,
        reviewflowPr,
      });
    }
    await updatePrCommentBodyOptions(
      pullRequest,
      context,
      repoContext,
      reviewflowPrContext,
      {
        autoMerge: false,
      },
    );
    await setAutoMergeRequestedBy({
      appContext,
      reviewflowPr,
      requestedBy: null,
    });
  }

  await createCommentOnce(context, {
    pullRequestNumber: pullRequest.number,
    marker: refusalMarkers[refusal],
    body: createRefusalBody(refusal, login, commitMessage),
  });
};
