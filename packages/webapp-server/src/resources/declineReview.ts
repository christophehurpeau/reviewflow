import { hasPostedDeclineReason } from "@reviewflow/core";
import type { MongoStores, ReviewflowPr } from "@reviewflow/core";
import type {
  DeclineReviewParams,
  ReviewDecline,
  ReviewDeclineState,
} from "@reviewflow/modules";
import { ResourcesServerError } from "liwi-resources-server";
import { Logger } from "nightingale-logger";
import { callBotApi } from "../botApi.ts";
import { postDeclineReasonAsUser } from "../github/reviewAsUser.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { requireOrgMember } from "./requireAuth.ts";
import { toPrHeading } from "./toPrHeading.ts";

const logger = new Logger("reviewflow:webapp-server:declineReview");

/** refuses someone outside the account */
const requireTeamIds = async (
  mongoStores: MongoStores,
  accountId: number,
  user: AuthenticatedWsUser,
): Promise<number[]> => {
  if (accountId === user.id) return [];
  const { orgMember } = await requireOrgMember(mongoStores, accountId, user);
  return orgMember.teams.map(({ id }) => id);
};

const getReviewDeclineState = (
  pr: ReviewflowPr,
  userId: number,
  teamIds: number[],
): ReviewDeclineState => {
  // absent on the oldest documents
  const reviews = pr.reviews as Partial<ReviewflowPr["reviews"]> | undefined;
  const isUser = ({ id }: { id: number }): boolean => id === userId;

  if (pr.isClosed) return "closed";
  if (reviews?.teamReviewRequested?.some(({ id }) => teamIds.includes(id))) {
    return "requested-by-team";
  }
  if (!reviews?.reviewRequested?.some(isUser)) {
    return reviews?.reviewed?.some(isUser) ? "reviewed" : "not-requested";
  }
  return hasPostedDeclineReason(pr, userId)
    ? "reason-posted"
    : "requested-by-name";
};

interface StoredReviewDecline {
  pr: ReviewflowPr;
  decline: ReviewDecline;
}

const readStoredReviewDecline = async (
  mongoStores: MongoStores,
  prId: string,
  user: AuthenticatedWsUser,
): Promise<StoredReviewDecline> => {
  const pr = await mongoStores.prs.findByKey(prId);
  if (!pr) {
    throw new ResourcesServerError("NOT_FOUND", "Unknown pull request");
  }
  const teamIds = await requireTeamIds(mongoStores, pr.account.id, user);
  const state = getReviewDeclineState(pr, user.id, teamIds);
  return { pr, decline: { ...toPrHeading(pr), state } };
};

export const readReviewDecline = async (
  mongoStores: MongoStores,
  prId: string,
  user: AuthenticatedWsUser,
): Promise<ReviewDecline> => {
  const { decline } = await readStoredReviewDecline(mongoStores, prId, user);
  return decline;
};

const storeDecline = async (
  mongoStores: MongoStores,
  pr: ReviewflowPr,
  userId: number,
): Promise<void> => {
  try {
    await mongoStores.prs.partialUpdateOne(pr, {
      $set: { [`reviewDeclines.${userId}`]: new Date() } as any,
    });
  } catch (error) {
    logger.error(
      "The reason of a decline is posted on github but could not be stored: declining again posts it again",
      {
        prId: pr._id,
        message: error instanceof Error ? error.message : undefined,
      },
    );
    throw error;
  }
};

/**
 * The bot removes the request: GitHub may refuse it to a reviewer who can only
 * read the repository. The reason is recorded once posted, so declining again
 * after a failed removal does not post it twice.
 */
export const declineReviewForUser = async (
  mongoStores: MongoStores,
  { prId, reason }: DeclineReviewParams,
  user: AuthenticatedWsUser,
): Promise<ReviewDecline> => {
  const { pr, decline } = await readStoredReviewDecline(
    mongoStores,
    prId,
    user,
  );

  if (decline.state === "requested-by-name") {
    if (!reason) {
      throw new ResourcesServerError("BAD_REQUEST", "A reason is required");
    }
    await postDeclineReasonAsUser(user.accessToken, pr, reason);
    await storeDecline(mongoStores, pr, user.id);
  } else if (decline.state !== "reason-posted") {
    return decline;
  }

  try {
    await callBotApi("/pull-request/remove-declined-review-request", {
      prId,
      userId: user.id,
    });
  } catch (error) {
    logger.error("Could not remove the declined review request", {
      prId,
      message: error instanceof Error ? error.message : undefined,
    });
    if (decline.state === "reason-posted") throw error;
    return { ...decline, state: "reason-posted" };
  }
  return { ...decline, state: "declined" };
};
