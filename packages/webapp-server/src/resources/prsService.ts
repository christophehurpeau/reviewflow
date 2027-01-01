import {
  buildClosedPrsQuery,
  buildPrBucketQuery,
  buildPullRequestUrl,
  prAccountOptionsOf,
  readPrAccountsOptions,
  reviewedWithReviewer,
  reviewsAfterRequestingAgain,
  skipCiCommitMessage,
  toPrSummary,
} from "@reviewflow/core";
import type {
  MongoStores,
  PrAccountOptions,
  PrBucketAccount,
} from "@reviewflow/core";
import { declineReasonMaxLength, prBucketsInOrder } from "@reviewflow/modules";
import type {
  EnableAutoMergeParams,
  PrHeading,
  PrsService,
  ReviewDecline,
  StartReviewResult,
} from "@reviewflow/modules";
import { ResourcesServerError } from "liwi-resources-server";
import type { ServiceResource } from "liwi-resources-server";
import { NotFoundError } from "liwi-store";
import { z } from "zod";
import type { ResourcesContext } from "../ResourcesContext.ts";
import {
  createHeadMovedError,
  enableAutoMergeAsUser,
} from "../github/enableAutoMergeAsUser.ts";
import {
  createReviewAsUser,
  requestOwnReviewAgain,
} from "../github/reviewAsUser.ts";
import { declineReviewForUser, readReviewDecline } from "./declineReview.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import type { MembershipScopes } from "./membershipScopes.ts";
import { githubIdSchema } from "./paramsSchemas.ts";
import {
  requireAccount,
  requireAccounts,
  requireAuthenticatedUser,
} from "./requireAuth.ts";
import {
  createScopedQuery,
  matchNothing,
  toScopeOrUndefined,
} from "./scopedQuery.ts";
import { toPrHeading } from "./toPrHeading.ts";

const prParamsSchema = z.object({ prId: z.string() });

const getPrHeadingForUser = async (
  mongoStores: MongoStores,
  prId: string,
  loggedInUser: AuthenticatedWsUser,
): Promise<PrHeading> => {
  const pr = await mongoStores.prs.findByKey(prId);
  if (!pr) {
    throw new ResourcesServerError("NOT_FOUND", "Unknown pull request");
  }

  await requireAccount(mongoStores, pr.account.id, loggedInUser);

  return toPrHeading(pr);
};

const startReviewForUser = async (
  mongoStores: MongoStores,
  prId: string,
  loggedInUser: AuthenticatedWsUser,
): Promise<StartReviewResult> => {
  const pr = await mongoStores.prs.findByKey(prId);
  if (!pr) {
    throw new ResourcesServerError("NOT_FOUND", "Unknown pull request");
  }

  // the client only sends a pr id, the document supplies the account the
  // membership is proved against
  const { user } = await requireAccount(
    mongoStores,
    pr.account.id,
    loggedInUser,
  );

  const prUrl = buildPullRequestUrl(pr);
  const reviewer = { id: user.id, login: user.login };

  // asked for a review they have already been through: the pull request
  // already sits in the re-requested reviews, which is where starting it
  // would put it, so there is nothing to start. A press that follows one this
  // document already records lands here too
  const isAskedAgain =
    (pr.reviews?.reviewed?.some(({ id }) => id === user.id) ?? false) &&
    (pr.reviews?.reviewRequested?.some(({ id }) => id === user.id) ?? false);
  if (isAskedAgain) return { prUrl };

  if (pr.isClosed) {
    throw new ResourcesServerError(
      "BAD_REQUEST",
      "This pull request is closed",
    );
  }

  // github, called with the user's own token, is the authority on whether
  // they may review this pull request at all: it answers before mongo is
  // touched, and a repository they cannot read answers 404
  await createReviewAsUser(user.accessToken, pr);

  // the comment retires the request the reviewer was answering, their own
  // and their teams' alike, and leaves any approval they had standing.
  // Asking again is what puts the review back on them by name and takes
  // that approval out of the count
  const requestedAgain = await requestOwnReviewAgain(
    user.accessToken,
    pr,
    user.login,
  );

  try {
    await mongoStores.prs.partialUpdateOne(
      pr,
      requestedAgain
        ? {
            $set: {
              reviews: reviewsAfterRequestingAgain(pr.reviews, reviewer),
            },
          }
        : // github would not ask again, so only the review itself happened:
          // recording no more than that leaves the next webhook to reconcile
          {
            $set: {
              "reviews.reviewed": reviewedWithReviewer(
                pr.reviews?.reviewed,
                reviewer,
              ),
            },
          },
    );
  } catch (error) {
    // the review is on github already: the document went away in between
    // (archive, repository or installation removal), nothing left to record
    if (!(error instanceof NotFoundError)) throw error;
  }

  return { prUrl };
};

const readSkipCiLabel = async (
  mongoStores: MongoStores,
  accountId: number,
): Promise<string> => {
  const { skipCiLabel } = prAccountOptionsOf(
    await readPrAccountsOptions(mongoStores, [accountId]),
    accountId,
  );
  if (skipCiLabel === null) {
    throw new ResourcesServerError(
      "BAD_REQUEST",
      "This account has no skip-ci label",
    );
  }
  return skipCiLabel;
};

const enableAutoMergeForUser = async (
  mongoStores: MongoStores,
  { prId, headSha, withSkipCi }: EnableAutoMergeParams,
  loggedInUser: AuthenticatedWsUser,
): Promise<void> => {
  const pr = await mongoStores.prs.findByKey(prId);
  if (!pr) {
    throw new ResourcesServerError("NOT_FOUND", "Unknown pull request");
  }

  const { user } = await requireAccount(
    mongoStores,
    pr.account.id,
    loggedInUser,
  );

  if (pr.isClosed) {
    throw new ResourcesServerError(
      "BAD_REQUEST",
      "This pull request is closed",
    );
  }
  // a page opened before the push, or before this param existed, too
  if ((pr.headSha ?? null) !== (headSha ?? null)) throw createHeadMovedError();
  if (!pr.autoMergeCommitMessage) {
    throw new ResourcesServerError(
      "BAD_REQUEST",
      "reviewflow has not written the commit message of this pull request yet, try again in a moment",
    );
  }

  if (!withSkipCi) {
    await enableAutoMergeAsUser(user.accessToken, pr, {
      commitMessage: pr.autoMergeCommitMessage,
      headSha,
    });
    return;
  }

  const skipCiLabel = await readSkipCiLabel(mongoStores, pr.account.id);
  const hasLabel = (pr.labels ?? []).some(({ name }) => name === skipCiLabel);
  await enableAutoMergeAsUser(user.accessToken, pr, {
    commitMessage: skipCiCommitMessage(pr.autoMergeCommitMessage, pr.pr.number),
    headSha,
    labelToAdd: hasLabel ? undefined : skipCiLabel,
  });
};

interface MyPrsScope {
  accounts: PrBucketAccount[];
  /** by account id */
  accountsOptions: Record<number, PrAccountOptions>;
}

/** the send in flight under a key answers the ones arriving meanwhile */
const createInFlight = <Result>() => {
  const pending = new Map<string, Promise<Result>>();
  return (key: string, run: () => Promise<Result>): Promise<Result> => {
    const inFlight = pending.get(key);
    if (inFlight) return inFlight;
    const started = run().finally(() => {
      pending.delete(key);
    });
    pending.set(key, started);
    return started;
  };
};

export const createPrsService = (
  { mongoStores }: ResourcesContext,
  scopes: MembershipScopes,
): ServiceResource<PrsService, AuthenticatedWsUser> => {
  /**
   * Starting or declining a review comments on the pull request, and the
   * document that decides whether it still has to be done is written back only
   * once github answered. A second send arriving inside that window
   * — the reviewer's websocket reconnected, the link is open twice — reads the
   * same pre-write document and comments again, so it is answered with the
   * send already in flight instead of being run.
   *
   * In process on purpose: the webapp server runs as one node process, which
   * its liwi subscriptions already require.
   */
  const startReviewOnce = createInFlight<StartReviewResult>();
  const declineReviewOnce = createInFlight<ReviewDecline>();

  return {
    paramsSchemas: {
      queries: {
        queryMyPrs: z.object({
          accountId: githubIdSchema.nullable(),
          bucket: z.enum([...prBucketsInOrder, "closed"]),
        }),
      },
      operations: {
        getPrHeading: prParamsSchema,
        startReview: prParamsSchema,
        getReviewDecline: prParamsSchema,
        declineReview: prParamsSchema.extend({
          reason: z
            .string()
            .trim()
            .min(1)
            .max(declineReasonMaxLength)
            .nullable(),
        }),
        enableAutoMerge: prParamsSchema.extend({
          // both absent from older clients
          headSha: z.string().nullable().default(null),
          withSkipCi: z.boolean().default(false),
        }),
      },
    },
    queries: {
      queryMyPrs: async ({ accountId, bucket }, loggedInUser) => {
        const { user, accounts } = await requireAccounts(
          mongoStores,
          accountId,
          loggedInUser,
        );

        const resolveScope = async (
          scopeAccounts: PrBucketAccount[],
        ): Promise<MyPrsScope> => ({
          accounts: scopeAccounts,
          accountsOptions: await readPrAccountsOptions(
            mongoStores,
            scopeAccounts.map((account) => account.accountId),
          ),
        });

        const createQuery = (scope: MyPrsScope | undefined) => {
          const context = { userId: user.id, accounts: scope?.accounts ?? [] };
          const { criteria, sort } =
            bucket === "closed"
              ? buildClosedPrsQuery(context)
              : buildPrBucketQuery(bucket, context);
          const viewersByAccountId = new Map(
            context.accounts.map(({ accountId: id, teams = [] }) => [
              id,
              { id: user.id, teamIds: teams.map((team) => team.id) },
            ]),
          );
          return mongoStores.prs.createQueryCollection({
            criteria: scope ? criteria : matchNothing,
            sort,
            limit: 100,
            transformer: (pr) =>
              toPrSummary(
                pr,
                prAccountOptionsOf(scope?.accountsOptions ?? {}, pr.account.id),
                viewersByAccountId.get(pr.account.id),
              ),
          });
        };

        if (accountId === user.id) {
          return createQuery(await resolveScope(accounts));
        }

        return createScopedQuery({
          user,
          scopes,
          resolveScope: () =>
            toScopeOrUndefined(async () =>
              requireAccounts(mongoStores, accountId, user).then((resolved) =>
                resolveScope(resolved.accounts),
              ),
            ),
          createQuery,
        });
      },
    },
    operations: {
      getPrHeading: async ({ prId }, loggedInUser) => {
        const user = requireAuthenticatedUser(loggedInUser);
        return getPrHeadingForUser(mongoStores, prId, user);
      },
      startReview: async ({ prId }, loggedInUser) => {
        const user = requireAuthenticatedUser(loggedInUser);
        return startReviewOnce(`${prId}:${user.id}`, () =>
          startReviewForUser(mongoStores, prId, user),
        );
      },
      getReviewDecline: async ({ prId }, loggedInUser) => {
        const user = requireAuthenticatedUser(loggedInUser);
        return readReviewDecline(mongoStores, prId, user);
      },
      declineReview: async (params, loggedInUser) => {
        const user = requireAuthenticatedUser(loggedInUser);
        return declineReviewOnce(`${params.prId}:${user.id}`, () =>
          declineReviewForUser(mongoStores, params, user),
        );
      },
      enableAutoMerge: async (params, loggedInUser) => {
        const user = requireAuthenticatedUser(loggedInUser);
        await enableAutoMergeForUser(mongoStores, params, user);
      },
    },
  };
};
