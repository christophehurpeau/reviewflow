import {
  createHealthChecker,
  createToPrDetail,
  healthHttpStatus,
  prAccountOptionsOf,
  readPrAccountsOptions,
  resolveMergeBy,
} from "@reviewflow/core";
import type { Request, RequestHandler, Response } from "express";
import express, { Router } from "express";
import type { ResourcesContext } from "../ResourcesContext.ts";
import type { SubscriptionSlots } from "../resources/subscriptionLimits.ts";
import {
  createSubscriptionSlots,
  readSubscriptionLimits,
} from "../resources/subscriptionLimits.ts";
import {
  ApiError,
  apiErrorHandler,
  rateLimitedError,
  sendApiError,
} from "./apiErrors.ts";
import type { ApiAuth } from "./authenticatePersonalToken.ts";
import { authenticatePersonalToken } from "./authenticatePersonalToken.ts";
import {
  parseBucket,
  parsePage,
  readBoard,
  readBucketPage,
  readClosedPrs,
  resolveBoardAccounts,
} from "./board.ts";
import { conversationResolutionRequired } from "./conversationResolution.ts";
import type { GetRelayState } from "./health.ts";
import { toHealthV1 } from "./health.ts";
import { lookupPrs, parseLookupTargets } from "./prsLookup.ts";
import { createRateLimiter } from "./rateLimiter.ts";
import { resolveRepository } from "./resolveRepository.ts";
import { sendJsonWithoutEtag } from "./sendJsonWithoutEtag.ts";
import { parseClosedWithinDays, serveStream } from "./stream.ts";
import { resolveTokenAccounts } from "./tokenAccounts.ts";

/** 60 requests at once, then one a second: a poll every few seconds fits */
const tokenLimits = { capacity: 60, refillPerSecond: 1 };

/**
 * Taken before the token lookup and given back once the token is valid, so
 * guessing and floods, parallel ones with distinct tokens included, cost no
 * query
 */
const failedAuthLimits = { capacity: 10, refillPerSecond: 10 / 60 };

/** 200 targets of a repository and a branch name stay far below it */
const lookupBodyLimit = "100kb";

const apiAuthOf = (res: Response): ApiAuth => res.locals.apiAuth as ApiAuth;

/** a query parameter is a single string: repeated or nested ones are rejected */
const queryParam = (req: express.Request, name: string): string | undefined => {
  const value: unknown = req.query[name];
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value === "") {
    throw new ApiError(
      "badRequest",
      `\`${name}\` must be a single, non-empty value`,
    );
  }
  return value;
};

const isUnauthenticated = (error: unknown): boolean =>
  error instanceof ApiError && error.code === "unauthenticated";

export interface ApiRouterOptions {
  getRelayState: GetRelayState;
  /** shared with the resources websocket: a stream holds a live subscription */
  subscriptionSlots?: SubscriptionSlots;
}

/**
 * Read-only api for tools outside the webapp, authenticated by personal tokens
 * only: the cookie session never reaches it, and these tokens never reach the
 * resources websocket. No CORS headers: a browser must not hold a token.
 * Documented in docs/api.md.
 */
export default function apiRouter(
  { mongoStores }: ResourcesContext,
  {
    getRelayState,
    subscriptionSlots = createSubscriptionSlots(readSubscriptionLimits()),
  }: ApiRouterOptions,
): Router {
  const router = Router();
  const tokenLimiter = createRateLimiter(tokenLimits);
  const failedAuthLimiter = createRateLimiter(failedAuthLimits);
  const healthChecker = createHealthChecker(mongoStores);
  const openStreams = new Map<string, number>();

  const pendingAuths = new Map<string, Promise<ApiAuth>>();

  /**
   * Requests sent in parallel with the same token from the same ip, such as a
   * client loading its board, share one lookup and one failed-auth attempt:
   * reserving one each would refuse a valid client past the failed-auth
   * capacity.
   */
  const authenticateOnce = (req: Request, ip: string): Promise<ApiAuth> => {
    const key = `${ip}\n${req.headers.authorization ?? ""}`;
    const pending = pendingAuths.get(key);
    if (pending) return pending;

    const blockedFor = failedAuthLimiter.consume(ip);
    if (blockedFor !== undefined) {
      return Promise.reject(rateLimitedError(blockedFor));
    }

    const lookup = authenticatePersonalToken(mongoStores, req)
      .then(
        (auth) => {
          failedAuthLimiter.refund(ip);
          return auth;
        },
        (error: unknown) => {
          if (!isUnauthenticated(error)) failedAuthLimiter.refund(ip);
          throw error;
        },
      )
      .finally(() => pendingAuths.delete(key));
    pendingAuths.set(key, lookup);
    return lookup;
  };

  const authenticate: RequestHandler = async (req, res, next) => {
    const auth = await authenticateOnce(req, req.ip ?? "unknown");

    const waitFor = tokenLimiter.consume(auth.token._id);
    if (waitFor !== undefined) throw rateLimitedError(waitFor);

    res.locals.apiAuth = auth;
    next();
  };

  // before `authenticate`, outside both limiters: a failed-auth block must not
  // hide the health of the server, and the checker bounds its own cost
  router.get("/health/v1", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    sendJsonWithoutEtag(
      res,
      toHealthV1(await healthChecker.check(), getRelayState()),
    );
  });

  // for load balancers and container probes, which read the HTTP status only.
  // The relay is left out: a bot restart must not take the webapp, which still
  // serves, out of a load balancer
  router.get("/health", async (_req, res) => {
    const status = await healthChecker.check();
    res.set("Cache-Control", "no-store");
    res.status(healthHttpStatus(status));
    sendJsonWithoutEtag(res, { status });
  });

  router.use(authenticate);

  router.get("/me/v1", async (req, res) => {
    const auth = apiAuthOf(res);
    const accounts = await resolveTokenAccounts(mongoStores, auth);

    res.json({
      user: auth.user,
      accounts: accounts.map(({ id, login, type, teams }) => ({
        id,
        login,
        type,
        teams: teams.map((team) => ({
          id: team.id,
          slug: team.slug,
          name: team.name,
        })),
      })),
      token: {
        name: auth.token.name,
        createdAt: auth.token.created.toISOString(),
        scopes: ["read"],
      },
      serverTime: new Date().toISOString(),
    });
  });

  router.get("/pr/v1/:owner/:repo/:number", async (req, res) => {
    const auth = apiAuthOf(res);
    const { owner, repo, number } = req.params;
    const prNumber = /^[1-9]\d{0,14}$/.test(number) ? Number(number) : null;

    const resolved = await resolveRepository(mongoStores, auth, owner, repo);
    // 403 is decided on the account alone, whether or not the pull request
    // exists, so it is not a way to probe private repositories
    if (resolved.status === "forbidden") {
      throw new ApiError("forbidden", "The token cannot read this account");
    }

    const notFound = new ApiError("notFound", "Pull request not found");
    if (resolved.status !== "ok" || prNumber === null) throw notFound;
    const [pr, mergeBy, accountsOptions] = await Promise.all([
      mongoStores.prs.findOne({
        "account.id": resolved.account.id,
        "repo.id": resolved.repository._id,
        "pr.number": prNumber,
      }),
      resolveMergeBy(mongoStores, {
        account: resolved.account,
        userId: auth.user.id,
      }),
      readPrAccountsOptions(mongoStores, [resolved.account.id]),
    ]);
    if (!pr) throw notFound;

    const detail = createToPrDetail(
      {
        userId: auth.user.id,
        accounts: [
          { accountId: resolved.account.id, teams: resolved.account.teams },
        ],
      },
      accountsOptions,
    )(pr);
    const { automergeLabel, skipCiLabel } = prAccountOptionsOf(
      accountsOptions,
      resolved.account.id,
    );
    res.json({
      ...detail,
      conversationResolutionRequired: conversationResolutionRequired(
        resolved.repository.settings,
        detail.baseRef,
      ),
      automergeLabel,
      skipCiLabel,
      autoMergeCommitMessage: pr.autoMergeCommitMessage ?? null,
      mergeBy: mergeBy ?? null,
    });
  });

  router.get("/board/v1", async (req, res) => {
    const auth = apiAuthOf(res);
    const account = queryParam(req, "account");

    res.json(await readBoard(mongoStores, auth, account));
  });

  router.get("/board-bucket/v1", async (req, res) => {
    const auth = apiAuthOf(res);
    const bucket = parseBucket(queryParam(req, "bucket"));
    const page = parsePage(queryParam(req, "page"));
    const account = queryParam(req, "account");

    res.json(
      await readBucketPage(mongoStores, auth, { bucket, account, page }),
    );
  });

  router.get("/closed-prs/v1", async (req, res) => {
    const auth = apiAuthOf(res);
    const account = queryParam(req, "account");

    res.json(await readClosedPrs(mongoStores, auth, account));
  });

  router.get("/stream/v1", async (req, res) => {
    const auth = apiAuthOf(res);
    const account = queryParam(req, "account");
    const closedWithinDays = parseClosedWithinDays(
      queryParam(req, "closedWithinDays"),
    );

    await serveStream(res, {
      mongoStores,
      auth,
      closedWithinDays,
      resolveAccounts: () => resolveBoardAccounts(mongoStores, auth, account),
      slots: subscriptionSlots,
      openStreams,
    });
  });

  router.post(
    "/prs-lookup/v1",
    // runs after authentication: an anonymous body is never parsed
    (req, res, next) => {
      express.json({ limit: lookupBodyLimit })(req, res, (error?: unknown) => {
        next(
          error
            ? new ApiError(
                "badRequest",
                "The body is not valid JSON, or is too large",
              )
            : undefined,
        );
      });
    },
    async (req, res) => {
      const auth = apiAuthOf(res);
      const targets = parseLookupTargets(req.body);

      sendJsonWithoutEtag(res, {
        results: await lookupPrs(mongoStores, auth, targets),
      });
    },
  );

  router.use((req, res) => {
    sendApiError(res, "notFound", "Unknown endpoint");
  });
  router.use(apiErrorHandler);

  return router;
}
