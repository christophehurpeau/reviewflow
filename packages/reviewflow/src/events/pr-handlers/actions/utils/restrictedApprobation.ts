import { isThisBotLogin } from "../../../../utils/github/isBotUser.ts";

interface CheckIsMissingRestrictedApprobationOptions {
  restrictAutoMergeTo: string[] | undefined;
  authorLogin: string | undefined;
  approvedLogins: string[];
  /** the bot's approval on the auto-approve label holds for the head commit, see `checkIsAutoApprovedForHead` */
  isAutoApprovedForHead: boolean;
}

// a restricted approver cannot approve their own pull request, opening it is their approbation
export const checkIsMissingRestrictedApprobation = ({
  restrictAutoMergeTo,
  authorLogin,
  approvedLogins,
  isAutoApprovedForHead,
}: CheckIsMissingRestrictedApprobationOptions): boolean => {
  if (!restrictAutoMergeTo) return false;
  if (isAutoApprovedForHead) return false;
  if (authorLogin && restrictAutoMergeTo.includes(authorLogin)) return false;
  return !approvedLogins.some((login) => restrictAutoMergeTo.includes(login));
};

interface GetRestrictedReviewersToRequestOptions {
  restrictAutoMergeTo: string[] | undefined;
  authorLogin: string | undefined;
  requestedReviewerLogins: string[];
}

export const getRestrictedReviewersToRequest = ({
  restrictAutoMergeTo,
  authorLogin,
  requestedReviewerLogins,
}: GetRestrictedReviewersToRequestOptions): string[] => {
  if (!restrictAutoMergeTo) return [];
  return restrictAutoMergeTo.filter(
    (login) =>
      login !== authorLogin && !requestedReviewerLogins.includes(login),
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

/** the bot approved on the auto-approve label after checking this very head commit, for the default branch, under the `autoApproveLabel` config */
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
