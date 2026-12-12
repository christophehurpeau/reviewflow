import type { PullRequestRef } from "../api/pullRequest.ts";

/**
 * `owner/repo` and a positive number, as a request names a pull request, or
 * why not: what a route answers with a 400.
 */
export const pullRequestRefOf = (
  ownerRepo: unknown,
  number: unknown,
): PullRequestRef | string => {
  if (typeof ownerRepo !== "string" || !/^[^/\s]+\/[^/\s]+$/.test(ownerRepo)) {
    return "repo must be owner/repo";
  }
  if (typeof number !== "number" || !Number.isInteger(number) || number < 1) {
    return "number must be a pull request number";
  }
  return { ownerRepo, number };
};
