import { createHash } from "node:crypto";
import type { ReviewflowPr } from "@reviewflow/core";
import type { AutoApproveLabel, UserRef } from "@reviewflow/modules";
import { isThisBotLogin } from "../../../../utils/github/isBotUser.ts";
import type { StoredPush } from "./pushes.ts";

/** matched by id: a renamed login can be registered by another account */
const isRestrictedApprover = (
  restrictAutoMergeTo: UserRef[],
  accountId: number | null | undefined,
): boolean => restrictAutoMergeTo.some(({ id }) => id === accountId);

export interface Approval {
  userId: number;
  /** absent when unknown */
  at: Date | undefined;
}

export const toApprovals = (
  reviews: ReviewflowPr["reviews"] | undefined,
): Approval[] =>
  (reviews?.approved ?? []).map(({ id }) => ({
    userId: id,
    at: reviews?.reviewed?.find((review) => review.id === id)?.endedAt,
  }));

/** the last push of someone who is not a restricted approver, as a timestamp */
const getLastOtherPushTime = (
  restrictAutoMergeTo: UserRef[],
  lastPushes: StoredPush[],
): number =>
  Math.max(
    -Infinity,
    ...lastPushes
      .filter(
        ({ userId }) => !isRestrictedApprover(restrictAutoMergeTo, userId),
      )
      .map(({ at }) => at.getTime()),
  );

interface CheckIsMissingRestrictedApprobationOptions {
  restrictAutoMergeTo: UserRef[] | undefined;
  authorId: number | undefined;
  approvals: Approval[];
  lastPushes: StoredPush[] | undefined;
  /** the bot's approval on the auto-approve label holds for the head commit, see `checkIsAutoApprovedForHead` */
  isAutoApprovedForHead: boolean;
}

/**
 * A restricted approver cannot approve their own pull request: opening it, then
 * pushing to it, is their approbation. A push of someone else ends the
 * approbations given before it.
 */
export const checkIsMissingRestrictedApprobation = ({
  restrictAutoMergeTo,
  authorId,
  approvals,
  lastPushes = [],
  isAutoApprovedForHead,
}: CheckIsMissingRestrictedApprobationOptions): boolean => {
  if (!restrictAutoMergeTo) return false;
  if (isAutoApprovedForHead) return false;

  const lastOtherPushTime = getLastOtherPushTime(
    restrictAutoMergeTo,
    lastPushes,
  );
  const isAfterOtherPushes = (at: Date | undefined): boolean =>
    lastOtherPushTime === -Infinity ||
    (at !== undefined && at.getTime() > lastOtherPushTime);

  if (
    isRestrictedApprover(restrictAutoMergeTo, authorId) &&
    isAfterOtherPushes(lastPushes.find(({ userId }) => userId === authorId)?.at)
  ) {
    return false;
  }
  return !approvals.some(
    ({ userId, at }) =>
      isRestrictedApprover(restrictAutoMergeTo, userId) &&
      isAfterOtherPushes(at),
  );
};

interface GetRestrictedReviewersToRequestOptions {
  restrictAutoMergeTo: UserRef[] | undefined;
  authorId: number | undefined;
  requestedReviewerIds: number[];
}

export const getRestrictedReviewersToRequest = ({
  restrictAutoMergeTo,
  authorId,
  requestedReviewerIds,
}: GetRestrictedReviewersToRequestOptions): UserRef[] => {
  if (!restrictAutoMergeTo) return [];
  return restrictAutoMergeTo.filter(
    ({ id }) => id !== authorId && !requestedReviewerIds.includes(id),
  );
};

export const hashAutoApproveLabelOption = ({
  authors,
  allowedFiles,
}: AutoApproveLabel): string =>
  createHash("sha256")
    .update(
      JSON.stringify([
        authors.map(({ id }) => id).toSorted((a, b) => a - b),
        allowedFiles ?? null,
      ]),
    )
    .digest("hex");

/** none once the option it was checked under changed */
export const readAutoApprovedHeadSha = (
  {
    autoApprovedHeadSha,
    autoApprovedOption,
  }: Pick<ReviewflowPr, "autoApprovedHeadSha" | "autoApprovedOption">,
  option: AutoApproveLabel | undefined,
): string | undefined =>
  option && autoApprovedOption === hashAutoApproveLabelOption(option)
    ? autoApprovedHeadSha
    : undefined;

interface CheckIsAutoApprovedForHeadOptions {
  hasAutoApproveLabelConfig: boolean;
  hasAutoApproveLabel: boolean;
  isTargetingDefaultBranch: boolean;
  autoApprovedHeadSha: string | undefined;
  headSha: string;
  approvedLogins: string[];
}

/** the bot approved on the auto-approve label after checking this very head commit, for the default branch, under the `autoApproveLabel` option */
export const checkIsAutoApprovedForHead = ({
  hasAutoApproveLabelConfig,
  hasAutoApproveLabel,
  isTargetingDefaultBranch,
  autoApprovedHeadSha,
  headSha,
  approvedLogins,
}: CheckIsAutoApprovedForHeadOptions): boolean =>
  hasAutoApproveLabelConfig &&
  hasAutoApproveLabel &&
  isTargetingDefaultBranch &&
  autoApprovedHeadSha === headSha &&
  approvedLogins.some(isThisBotLogin);
