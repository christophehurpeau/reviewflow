/**
 * reviewflow's page declining a review asked from the signed-in user: `prId` is
 * the pull request's `id` in reviewflow.
 */
export const declineReviewUrl = (reviewflowUrl: string, prId: string): string =>
  `${reviewflowUrl}/decline-review?prId=${encodeURIComponent(prId)}`;
