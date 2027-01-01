import {
  createNamePatternsMatcher,
  matchesAnyNamePattern,
} from "@reviewflow/modules";
/* oxlint-disable typescript/no-unnecessary-condition */
import type { ChecksAndStatuses } from "../models/ChecksAndStatuses.ts";

export type ChecksAndStatusesState = "failed" | "passed" | "pending";

export interface FailedCheckOrStatus {
  name: string;
  /** set by whoever reported the check or status: untrusted */
  url: string | null;
}

export interface FailedOrWaitingChecksAndStatuses {
  /** `failedChecks` then `failedStatuses`, each with its own url */
  failedChecksAndStatuses: FailedCheckOrStatus[];
  failedChecks: string[];
  pendingChecks: string[];
  failedStatuses: string[];
  pendingStatuses: string[];
  state: ChecksAndStatusesState;
}

const passedCheckConclusions: ReadonlySet<string> = new Set([
  "neutral",
  "skipped",
  "success",
]);

/** any other conclusion fails, `action_required` and `stale` included */
export const isPassedCheckConclusion = (conclusion: string): boolean =>
  passedCheckConclusions.has(conclusion);

/** `checksAllowedToFail`: name patterns, see `matchesNamePattern` */
export const isCheckNotAllowedToFail = (
  checksAllowedToFail: readonly string[],
  checkName: string,
): boolean =>
  !checkName || !matchesAnyNamePattern(checksAllowedToFail, checkName);

export const isPendingCheckShouldBeIgnored = (
  checkName: string | undefined,
): boolean | undefined =>
  // see https://github.com/christophehurpeau/nightingale/pull/643, when label change codecov check goes to in-progress again
  checkName?.includes("codecov") || checkName?.includes("/hold-");

const isDefinedName = (name: string | undefined): name is string => !!name;

export const getFailedOrWaitingChecksAndStatuses = (
  { checksConclusionRecord, statusesConclusionRecord }: ChecksAndStatuses,
  checksAllowedToFail: readonly string[],
): FailedOrWaitingChecksAndStatuses => {
  const checksEntries = Object.entries(checksConclusionRecord);
  const statusesEntries = Object.entries(statusesConclusionRecord);
  const isAllowedToFail = createNamePatternsMatcher(checksAllowedToFail);

  const failedChecksWithUrl = checksEntries
    .filter(
      ([, check]) =>
        check?.conclusion != null &&
        !isPassedCheckConclusion(check.conclusion) &&
        !check.name.includes("/hold-") &&
        !(check.name && isAllowedToFail(check.name)),
    )
    .map(([checkId, check]) => ({
      name: check?.name || checkId,
      url: check?.details_url ?? null,
    }))
    .filter(({ name }) => isDefinedName(name));

  const pendingChecks = checksEntries
    .filter(
      ([, check]) =>
        check &&
        check.conclusion == null &&
        !isPendingCheckShouldBeIgnored(check.name),
    )
    .map(([checkId, check]) => check?.name || checkId)
    .filter(isDefinedName);

  const failedStatusesWithUrl = statusesEntries
    .filter(
      ([, status]) =>
        (status?.state === "failure" || status?.state === "error") &&
        !status?.context.includes("/hold-") &&
        !(status.context && isAllowedToFail(status.context)),
    )
    .map(([, status]) => ({
      name: status?.context,
      url: status?.target_url ?? null,
    }))
    .filter(({ name }) => isDefinedName(name));

  const pendingStatuses = statusesEntries
    .filter(
      ([, status]) =>
        status?.state === "pending" &&
        !isPendingCheckShouldBeIgnored(status.context),
    )
    .map(([, status]) => status?.context)
    .filter(isDefinedName);

  const failedChecks = failedChecksWithUrl.map(({ name }) => name);
  const failedStatuses = failedStatusesWithUrl.map(({ name }) => name);

  const calcState = (): ChecksAndStatusesState => {
    if (failedChecks.length > 0 || failedStatuses.length > 0) return "failed";
    if (pendingChecks.length > 0 || pendingStatuses.length > 0) {
      return "pending";
    }
    return "passed";
  };

  return {
    failedChecksAndStatuses: [...failedChecksWithUrl, ...failedStatusesWithUrl],
    failedChecks,
    pendingChecks,
    failedStatuses,
    pendingStatuses,
    state: calcState(),
  };
};
