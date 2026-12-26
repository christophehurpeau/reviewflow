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

interface IsApprovalCountedOptions<EventName extends EventsWithRepository> {
  context: ProbotEvent<EventName>;
  repoContext: RepoContext;
  approver: ReviewerWithState;
}

/**
 * Without a branch protection requiring reviews, github merges whatever
 * reviewflow decides, so only an approval github itself would count does:
 * from someone with write access. Among apps, only reviewflow and the apps the
 * account config trusts count. Write access implies an owner, member or
 * collaborator association, which spares the permission request for everyone
 * else.
 */
const isApprovalCounted = async <EventName extends EventsWithRepository>({
  context,
  repoContext,
  approver,
}: IsApprovalCountedOptions<EventName>): Promise<boolean> => {
  if (approver.type === "Bot") {
    return (
      isThisBotLogin(approver.login) ||
      repoContext.options.trustedApprovalApps.some(
        ({ id }) => id === approver.id,
      )
    );
  }
  if (!isTrustedAuthorAssociation(approver.authorAssociation)) return false;
  return readHasWriteAccess(context, approver.login);
};

interface ReadCountedApproverIdsOptions<
  EventName extends EventsWithRepository,
> {
  context: ProbotEvent<EventName>;
  repoContext: RepoContext;
  reviewsState: Omit<ReviewsState, "submittedReviews">;
}

export const readCountedApproverIds = async <
  EventName extends EventsWithRepository,
>({
  context,
  repoContext,
  reviewsState,
}: ReadCountedApproverIdsOptions<EventName>): Promise<Set<number>> => {
  const approvers = reviewsState.reviewersWithState.filter(
    ({ state }) => state === "APPROVED",
  );
  const counted = await Promise.all(
    approvers.map(async (approver) =>
      (await isApprovalCounted({ context, repoContext, approver }))
        ? [approver.id]
        : [],
    ),
  );
  return new Set(counted.flat());
};
