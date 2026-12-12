import type { PrState } from "../types/entities.ts";

/**
 * Why a review cannot approve or request changes, only comment. GitHub's api
 * still takes a verdict on a closed or merged pull request; its web ui does
 * not, and neither does reviewflow.
 */
export const verdictRefusal = (state: PrState): string | null =>
  state === "closed" || state === "merged"
    ? `The pull request is ${state}: a review can only comment.`
    : null;
