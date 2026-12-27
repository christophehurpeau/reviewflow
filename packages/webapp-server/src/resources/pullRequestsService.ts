import type { MongoStores, Repository } from "@reviewflow/core";
import type { PullRequestsService } from "@reviewflow/modules";
import type {
  GitHubTransport,
  PullRequestEdit,
  PullRequestRef,
} from "@reviewflow/sdk";
import {
  editPullRequest,
  fetchPullRequestCandidates,
  fetchPullRequestPart,
  fetchPullRequestRevisions,
  isPullRequestPart,
  isSha,
  parsePullRequestEdit,
  pullRequestParts,
  readGitHubDiff,
  readPrDetail,
} from "@reviewflow/sdk";
import { ResourcesServerError } from "liwi-resources-server";
import type { ServiceResource } from "liwi-resources-server";
import { z } from "zod";
import type { ResourcesContext } from "../ResourcesContext.ts";
import { createRateLimiter } from "../api/rateLimiter.ts";
import { findAccountRepository } from "../findAccountRepository.ts";
import { createUserTransport } from "../github/userTransport.ts";
import type { ReadStoredPullRequestParams } from "../readStoredPullRequest.ts";
import { readStoredPullRequest } from "../readStoredPullRequest.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { parsedByHandler } from "./paramsSchemas.ts";
import { requireAccounts, requireAuthenticatedUser } from "./requireAuth.ts";

/**
 * Per user. Opening a pull request takes under 10 requests; GitHub allows a
 * user 5,000 an hour, so a client asking in a loop cannot spend them all.
 */
const requestLimits = { capacity: 60, refillPerSecond: 1 };

const refSchema = z.object({ ownerRepo: z.string(), number: z.int() });

const badRequest = (message: string): ResourcesServerError =>
  new ResourcesServerError("BAD_REQUEST", message);

/** Params are typed by the client only: they are read as anything here. */
const parseRef = ({
  ownerRepo,
  number,
}: {
  ownerRepo: unknown;
  number: unknown;
}): PullRequestRef & { owner: string; repoName: string } => {
  const [, owner, repoName] =
    (typeof ownerRepo === "string"
      ? /^([\w-]+)\/([\w.-]+)$/.exec(ownerRepo)
      : null) ?? [];
  if (owner === undefined || repoName === undefined) {
    throw badRequest("Invalid repository");
  }
  if (!Number.isSafeInteger(number) || (number as number) <= 0) {
    throw badRequest("Invalid pull request number");
  }
  return {
    ownerRepo: `${owner}/${repoName}`,
    number: number as number,
    owner,
    repoName,
  };
};

interface UserRepository {
  account: ReadStoredPullRequestParams["account"];
  repository: Repository;
}

/**
 * The repository, among those of the user's own account and of the orgs they
 * belong to. The answer is the same for an account that is not theirs and for a
 * repository reviewflow does not know, so it tells nothing about either.
 */
const requireUserRepository = async (
  mongoStores: MongoStores,
  user: AuthenticatedWsUser,
  { owner, repoName }: { owner: string; repoName: string },
): Promise<UserRepository> => {
  const { accounts } = await requireAccounts(mongoStores, null, user);
  const orgs = await mongoStores.orgs.findAll({
    _id: {
      $in: accounts
        .map(({ accountId }) => accountId)
        .filter((accountId) => accountId !== user.id),
    },
  });
  const named = [
    { id: user.id, login: user.login, type: "User" as const },
    ...orgs.map(({ _id, login }) => ({
      id: _id,
      login,
      type: "Organization" as const,
    })),
  ].find(({ login }) => login.toLowerCase() === owner.toLowerCase());
  const repository = named
    ? await findAccountRepository(mongoStores, named, repoName)
    : undefined;
  if (!named || !repository) {
    throw new ResourcesServerError(
      "NOT_FOUND",
      "Reviewflow follows no such repository in your accounts",
    );
  }
  const teams =
    accounts.find(({ accountId }) => accountId === named.id)?.teams ?? [];
  return { account: { ...named, teams }, repository };
};

/**
 * The sdk raises GitHub's refusals as plain errors whose message is meant for
 * the user; anything else (a `TypeError`) is a bug, left to be logged and
 * answered as an internal error.
 */
const forwardRefusal = (error: unknown): never => {
  if (error instanceof Error && error.constructor === Error) {
    throw badRequest(error.message);
  }
  throw error;
};

export const createPullRequestsService = ({
  mongoStores,
}: ResourcesContext): ServiceResource<
  PullRequestsService,
  AuthenticatedWsUser
> => {
  const limiter = createRateLimiter(requestLimits);

  const asUser = async <Result>(
    params: PullRequestRef,
    loggedInUser: AuthenticatedWsUser | undefined,
    run: (transport: GitHubTransport, ref: PullRequestRef) => Promise<Result>,
  ): Promise<Result> => {
    const user = requireAuthenticatedUser(loggedInUser);
    const { owner, repoName, ...ref } = parseRef(params);
    const waitFor = limiter.consume(String(user.id));
    if (waitFor !== undefined) {
      throw new ResourcesServerError(
        "TOO_MANY_REQUESTS",
        `Too many requests, try again in ${String(waitFor)}s`,
      );
    }
    await requireUserRepository(mongoStores, user, { owner, repoName });
    return run(createUserTransport(user.accessToken), ref).catch(
      forwardRefusal,
    );
  };

  return {
    paramsSchemas: {
      operations: {
        getReviewflowPr: refSchema,
        getPart: refSchema.extend({ part: z.enum(pullRequestParts) }),
        getCandidates: refSchema,
        getRevisions: refSchema.extend({ subjectId: z.string() }),
        getDiff: refSchema.extend({ head: z.string(), base: z.string() }),
        edit: refSchema.extend({ edit: parsedByHandler<PullRequestEdit>() }),
      },
    },
    queries: {},
    operations: {
      getReviewflowPr: async (params, loggedInUser) => {
        const user = requireAuthenticatedUser(loggedInUser);
        const { owner, repoName, number } = parseRef(params);
        const pr = await readStoredPullRequest(mongoStores, {
          userId: user.id,
          number,
          ...(await requireUserRepository(mongoStores, user, {
            owner,
            repoName,
          })),
        });
        return { pr: pr === undefined ? null : readPrDetail(pr) };
      },
      getPart: async (params, loggedInUser) => {
        const { part } = params;
        if (!isPullRequestPart(part)) throw badRequest("Invalid part");
        return asUser(params, loggedInUser, (transport, ref) =>
          fetchPullRequestPart(transport, ref, part),
        );
      },
      getCandidates: async (params, loggedInUser) =>
        asUser(params, loggedInUser, fetchPullRequestCandidates),
      getRevisions: async (params, loggedInUser) => {
        const subjectId: unknown = params.subjectId;
        if (typeof subjectId !== "string" || subjectId === "") {
          throw badRequest("Invalid subject");
        }
        return asUser(params, loggedInUser, (transport) =>
          fetchPullRequestRevisions(transport, subjectId),
        );
      },
      getDiff: async (params, loggedInUser) => {
        const { head, base } = params;
        if (!isSha(head) || !isSha(base)) throw badRequest("Invalid range");
        return asUser(params, loggedInUser, (transport, ref) =>
          readGitHubDiff({ transport, ref, head, base }),
        );
      },
      edit: async (params, loggedInUser) => {
        const edit = parsePullRequestEdit(params.edit);
        if (typeof edit === "string") throw badRequest(edit);
        return asUser(params, loggedInUser, async (transport, ref) => ({
          edited: edit.kind,
          followUpError: await editPullRequest(transport, { ...ref, edit }),
        }));
      },
    },
  };
};
