import type { UserRef } from "@reviewflow/modules";
import { isThisBotLogin } from "../../../../utils/github/isBotUser.ts";

/** matched by id: a renamed login can be registered by another account */
const isRestrictedApprover = (
  restrictAutoMergeTo: UserRef[],
  accountId: number | undefined,
): boolean => restrictAutoMergeTo.some(({ id }) => id === accountId);

interface CheckIsMissingRestrictedApprobationOptions {
  restrictAutoMergeTo: UserRef[] | undefined;
  authorId: number | undefined;
  approverIds: number[];
  /** the bot's approval on the auto-approve label holds for the head commit, see `checkIsAutoApprovedForHead` */
  isAutoApprovedForHead: boolean;
}

// a restricted approver cannot approve their own pull request, opening it is their approbation
export const checkIsMissingRestrictedApprobation = ({
  restrictAutoMergeTo,
  authorId,
  approverIds,
  isAutoApprovedForHead,
}: CheckIsMissingRestrictedApprobationOptions): boolean => {
  if (!restrictAutoMergeTo) return false;
  if (isAutoApprovedForHead) return false;
  if (isRestrictedApprover(restrictAutoMergeTo, authorId)) return false;
  return !approverIds.some((id) =>
    isRestrictedApprover(restrictAutoMergeTo, id),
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
