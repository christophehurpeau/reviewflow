import type {
  EventsWithRepository,
  RepoContext,
} from "../../../context/repoContext.ts";
import type { ProbotEvent } from "../../../events/probot-types.ts";
import { isThisBotLogin } from "../isBotUser.ts";
import type { ReviewerWithState, ReviewsState } from "./reviews.ts";

const WRITE_PERMISSIONS = new Set(["admin", "write"]);

const TRUSTED_AUTHOR_ASSOCIATIONS = new Set([
  "OWNER",
  "MEMBER",
  "COLLABORATOR",
]);

const isTrustedAuthorAssociation = (
  authorAssociation: string | undefined,
): boolean =>
  authorAssociation !== undefined &&
  TRUSTED_AUTHOR_ASSOCIATIONS.has(authorAssociation);

const isNotFound = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "status" in error &&
  error.status === 404;

export const readHasWriteAccess = async <
  EventName extends EventsWithRepository,
>(
  context: ProbotEvent<EventName>,
  login: string,
): Promise<boolean> => {
  try {
    const { data } =
      await context.octokit.rest.repos.getCollaboratorPermissionLevel(
        context.repo({ username: login }),
      );
    return WRITE_PERMISSIONS.has(data.permission);
  } catch (error) {
    if (isNotFound(error)) return false;
    throw error;
  }
};

interface IsDecisionCountedOptions<EventName extends EventsWithRepository> {
  context: ProbotEvent<EventName>;
  repoContext: RepoContext;
  reviewer: ReviewerWithState;
}

/**
 * Without a branch protection requiring reviews, github merges whatever
 * reviewflow decides, so only a decision github itself would count does: from
 * someone with write access. Among apps, only reviewflow and the apps the
 * account config trusts count. Write access implies an owner, member or
 * collaborator association, which spares the permission request for everyone
 * else.
 */
const isDecisionCounted = async <EventName extends EventsWithRepository>({
  context,
  repoContext,
  reviewer,
}: IsDecisionCountedOptions<EventName>): Promise<boolean> => {
  if (reviewer.type === "Bot") {
    return (
      isThisBotLogin(reviewer.login) ||
      repoContext.options.trustedApprovalApps.some(
        ({ id }) => id === reviewer.id,
      )
    );
  }
  if (!isTrustedAuthorAssociation(reviewer.authorAssociation)) return false;
  return readHasWriteAccess(context, reviewer.login);
};

interface ReadCountedReviewerIdsOptions<
  EventName extends EventsWithRepository,
> {
  context: ProbotEvent<EventName>;
  repoContext: RepoContext;
  reviewsState: Omit<ReviewsState, "submittedReviews">;
}

/** those whose approval or request for changes counts */
export const readCountedReviewerIds = async <
  EventName extends EventsWithRepository,
>({
  context,
  repoContext,
  reviewsState,
}: ReadCountedReviewerIdsOptions<EventName>): Promise<Set<number>> => {
  const deciders = reviewsState.reviewersWithState.filter(
    ({ state }) => state === "APPROVED" || state === "CHANGES_REQUESTED",
  );
  const counted = await Promise.all(
    deciders.map(async (reviewer) =>
      (await isDecisionCounted({ context, repoContext, reviewer }))
        ? [reviewer.id]
        : [],
    ),
  );
  return new Set(counted.flat());
};
