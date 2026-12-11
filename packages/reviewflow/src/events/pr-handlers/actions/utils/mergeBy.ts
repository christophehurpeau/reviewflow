import type { AccountInfo, ReviewflowPr } from "@reviewflow/core";
import type { MergeBy } from "@reviewflow/modules";
import type { AppContext } from "../../../../context/AppContext.ts";
import type { RepoContext } from "../../../../context/repoContext.ts";
import { checkIfUserIsBot } from "../../../../utils/github/isBotUser.ts";

type AutoMergeRequester = NonNullable<ReviewflowPr["autoMergeRequestedBy"]>;

interface PossibleBotUser {
  id: number | bigint;
  login: string;
  type?: string | null;
}

export const checkIfIsHuman = (
  repoContext: RepoContext,
  user: PossibleBotUser,
): boolean =>
  !checkIfUserIsBot(repoContext, {
    login: user.login,
    type: user.type ?? undefined,
  });

export const getMergeBy = async (
  appContext: AppContext,
  userId: number,
): Promise<MergeBy | undefined> => {
  const user = await appContext.mongoStores.users.findByKey(userId);
  return user?.mergeBy;
};

export const checkIfMergedBySelf = async (
  repoContext: RepoContext,
  user: PossibleBotUser,
): Promise<boolean> =>
  checkIfIsHuman(repoContext, user) &&
  (await getMergeBy(repoContext.appContext, Number(user.id))) === "self";

interface SetAutoMergeRequestedByOptions {
  appContext: AppContext;
  reviewflowPr: ReviewflowPr;
  requestedBy: AutoMergeRequester | null;
}

export const setAutoMergeRequestedBy = async ({
  appContext,
  reviewflowPr,
  requestedBy,
}: SetAutoMergeRequestedByOptions): Promise<void> => {
  if (!requestedBy) {
    if (!reviewflowPr.autoMergeRequestedBy) return;
    delete reviewflowPr.autoMergeRequestedBy;
    await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
      $unset: { autoMergeRequestedBy: true },
    });
    return;
  }

  if (
    reviewflowPr.autoMergeRequestedBy?.id === requestedBy.id &&
    reviewflowPr.autoMergeRequestedBy.login === requestedBy.login
  ) {
    return;
  }
  reviewflowPr.autoMergeRequestedBy = requestedBy;
  await appContext.mongoStores.prs.partialUpdateOne(reviewflowPr, {
    $set: { autoMergeRequestedBy: requestedBy },
  });
};

interface RecordAutoMergeRequestOptions {
  repoContext: RepoContext;
  reviewflowPr: ReviewflowPr;
  sender: PossibleBotUser;
}

/** A bot sender is not recorded: on a bot pull request, the approver decides. */
export const recordAutoMergeRequest = async ({
  repoContext,
  reviewflowPr,
  sender,
}: RecordAutoMergeRequestOptions): Promise<void> => {
  if (!checkIfIsHuman(repoContext, sender)) return;
  await setAutoMergeRequestedBy({
    appContext: repoContext.appContext,
    reviewflowPr,
    requestedBy: { id: Number(sender.id), login: sender.login },
  });
};

const getLastDecisionTime = (
  reviewflowPr: ReviewflowPr,
  userId: number,
): number =>
  reviewflowPr.reviews.reviewed
    ?.find((review) => review.id === userId)
    ?.endedAt?.getTime() ?? 0;

export const findLastHumanApprover = (
  repoContext: RepoContext,
  reviewflowPr: ReviewflowPr,
): AccountInfo | undefined => {
  let last: AccountInfo | undefined;
  for (const approver of reviewflowPr.reviews.approved) {
    if (
      checkIfIsHuman(repoContext, approver) &&
      (!last ||
        getLastDecisionTime(reviewflowPr, approver.id) >=
          getLastDecisionTime(reviewflowPr, last.id))
    ) {
      last = approver;
    }
  }
  return last;
};
