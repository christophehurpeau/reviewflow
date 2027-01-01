import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MongoStores, ReviewflowPr } from "@reviewflow/core";
import type { ReviewDecline } from "@reviewflow/modules";
import { ResourcesServerError } from "liwi-resources-server";
import { callBotApi } from "../botApi.ts";
import { postDeclineReasonAsUser } from "../github/reviewAsUser.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { createPrsService } from "./prsService.ts";

vi.mock("../botApi.ts", () => ({
  callBotApi: vi.fn(),
  callBotApiForJson: vi.fn(),
}));
vi.mock("../github/reviewAsUser.ts", () => ({
  postDeclineReasonAsUser: vi.fn(),
}));

const jane: AuthenticatedWsUser = {
  id: 42,
  login: "jane",
  accessToken: "gh-token",
  sessionId: "session-id",
  signedInAt: 0,
};
const web = { id: 100, name: "web", slug: "web" };
const requestedByName = { reviewRequested: [{ id: 42, login: "jane" }] };

const buildPr = (
  reviews: Partial<ReviewflowPr["reviews"]>,
  overrides: Partial<ReviewflowPr> = {},
): ReviewflowPr =>
  ({
    _id: "pr-id",
    account: { id: 1, login: "reviewflow", type: "Organization" },
    repo: { id: 6, name: "api" },
    pr: { number: 30 },
    title: "feat: ship it",
    isClosed: false,
    reviews,
    ...overrides,
  }) as unknown as ReviewflowPr;

/** jane is a member of org 1, in its team web, and of nothing else */
const createService = (
  pr: ReviewflowPr | undefined,
  memberTeams: { teams?: (typeof web)[] } = { teams: [web] },
) => {
  const partialUpdateOne = vi.fn(
    (stored: ReviewflowPr, { $set }: { $set: Record<string, Date> }) => {
      const [[key, postedAt] = []] = Object.entries($set);
      const reviewerId = Number(key!.replace("reviewDeclines.", ""));
      stored.reviewDeclines = { [reviewerId]: postedAt! };
      return Promise.resolve(stored);
    },
  );
  const mongoStores = {
    prs: { findByKey: () => Promise.resolve(pr), partialUpdateOne },
    orgMembers: {
      findOne: ({
        "org.id": orgId,
        "user.id": userId,
      }: Record<string, number>) =>
        Promise.resolve(
          orgId === 1 && userId === jane.id
            ? { org: { id: 1 }, user: { id: userId }, ...memberTeams }
            : null,
        ),
    },
    orgs: { findByKey: (id: number) => Promise.resolve({ _id: id }) },
  } as unknown as MongoStores;
  const { operations } = createPrsService(
    { mongoStores },
    { watch: () => () => {} },
  );
  return {
    partialUpdateOne,
    read: () => operations.getReviewDecline({ prId: "pr-id" }, jane),
    decline: (
      reason: string | null = "I am away",
      user: AuthenticatedWsUser | undefined = jane,
    ): Promise<ReviewDecline> =>
      operations.declineReview({ prId: "pr-id", reason }, user),
    declineSignedOut: () =>
      operations.declineReview({ prId: "pr-id", reason: "No" }, undefined),
  };
};

beforeEach(() => {
  vi.mocked(callBotApi).mockReset().mockResolvedValue(undefined);
  vi.mocked(postDeclineReasonAsUser).mockReset().mockResolvedValue(undefined);
});

const expectNothingDone = (): void => {
  expect(postDeclineReasonAsUser).not.toHaveBeenCalled();
  expect(callBotApi).not.toHaveBeenCalled();
};

describe("declineReview", () => {
  it("posts the reason as the user, then has the bot remove their request", async () => {
    const order: string[] = [];
    vi.mocked(postDeclineReasonAsUser).mockImplementation(() => {
      order.push("comment");
      return Promise.resolve();
    });
    vi.mocked(callBotApi).mockImplementation(() => {
      order.push("removal");
      return Promise.resolve();
    });
    const { decline } = createService(buildPr(requestedByName));

    await expect(decline()).resolves.toEqual({
      orgLogin: "reviewflow",
      repoName: "api",
      number: 30,
      title: "feat: ship it",
      isClosed: false,
      state: "declined",
    });
    expect(order).toEqual(["comment", "removal"]);
    expect(postDeclineReasonAsUser).toHaveBeenCalledExactlyOnceWith(
      "gh-token",
      expect.objectContaining({ _id: "pr-id" }),
      "I am away",
    );
    expect(callBotApi).toHaveBeenCalledExactlyOnceWith(
      "/pull-request/remove-declined-review-request",
      { prId: "pr-id", userId: 42 },
    );
  });

  it.each([
    [
      "by name and through their team",
      buildPr({ ...requestedByName, teamReviewRequested: [web] }),
      "requested-by-team",
    ],
    [
      "through their team only",
      buildPr({ teamReviewRequested: [web] }),
      "requested-by-team",
    ],
    [
      "from someone else holding their login",
      buildPr({ reviewRequested: [{ id: 7, login: "jane" }] }),
      "not-requested",
    ],
    [
      "before they reviewed",
      buildPr({ reviewed: [{ id: 42, login: "jane" }] }),
      "reviewed",
    ],
    [
      "on a pull request closed since",
      buildPr(requestedByName, { isClosed: true }),
      "closed",
    ],
  ])("declines nothing asked %s", async (_name, pr, state) => {
    const { read, decline } = createService(pr);

    await expect(read()).resolves.toMatchObject({ state });
    await expect(decline()).resolves.toMatchObject({ state });
    expectNothingDone();
  });

  it("accepts a request also made to a team they are not in", async () => {
    const api: typeof web = { id: 101, name: "api", slug: "api" };
    const { decline } = createService(
      buildPr({ ...requestedByName, teamReviewRequested: [api] }),
    );

    await expect(decline()).resolves.toMatchObject({ state: "declined" });
  });

  it("reads a member stored before the teams", async () => {
    const { read } = createService(buildPr(requestedByName), {});

    expect(await read()).toMatchObject({ state: "requested-by-name" });
  });

  it("refuses without a reason", async () => {
    const { decline } = createService(buildPr(requestedByName));

    await expect(decline(null)).rejects.toThrow("A reason is required");
    expectNothingDone();
  });

  it("refuses someone outside the account", async () => {
    const account = {
      id: 99,
      login: "octo-org",
      type: "Organization",
    } as const;
    const { read, decline } = createService(
      buildPr(requestedByName, { account }),
    );

    await expect(read()).rejects.toThrow("You are not a member");
    await expect(decline()).rejects.toThrow("You are not a member");
    expectNothingDone();
  });

  it("refuses an unknown pull request and an unauthenticated caller", async () => {
    await expect(createService(undefined).decline()).rejects.toThrow(
      "Unknown pull request",
    );
    await expect(
      createService(buildPr(requestedByName)).declineSignedOut(),
    ).rejects.toThrow("Not authenticated");
    expectNothingDone();
  });

  it("removes nothing when github refused the comment", async () => {
    vi.mocked(postDeclineReasonAsUser).mockRejectedValue(
      new ResourcesServerError("FORBIDDEN", "The issue is locked"),
    );
    const { read, decline, partialUpdateOne } = createService(
      buildPr(requestedByName),
    );

    await expect(decline()).rejects.toThrow("The issue is locked");
    expect(partialUpdateOne).not.toHaveBeenCalled();
    expect(callBotApi).not.toHaveBeenCalled();
    await expect(read()).resolves.toMatchObject({ state: "requested-by-name" });
  });

  it("does not post the reason again after a failed removal", async () => {
    const unavailable = new ResourcesServerError(
      "UNAVAILABLE",
      "Could not reach the bot",
    );
    vi.mocked(callBotApi)
      .mockRejectedValueOnce(unavailable)
      .mockRejectedValueOnce(unavailable);
    const { read, decline } = createService(buildPr(requestedByName));

    await expect(decline()).resolves.toMatchObject({ state: "reason-posted" });
    await expect(read()).resolves.toMatchObject({ state: "reason-posted" });
    await expect(decline(null)).rejects.toThrow("Could not reach the bot");
    await expect(decline(null)).resolves.toMatchObject({ state: "declined" });
    expect(postDeclineReasonAsUser).toHaveBeenCalledOnce();
    expect(callBotApi).toHaveBeenCalledTimes(3);
  });

  it("removes nothing when the decline could not be stored", async () => {
    const { decline, partialUpdateOne } = createService(
      buildPr(requestedByName),
    );
    partialUpdateOne.mockRejectedValue(new Error("mongo is down"));

    await expect(decline()).rejects.toThrow("mongo is down");
    expect(callBotApi).not.toHaveBeenCalled();
  });

  it("posts the reason once for two sends at the same time", async () => {
    const { decline } = createService(buildPr(requestedByName));

    await Promise.all([decline(), decline()]);

    expect(postDeclineReasonAsUser).toHaveBeenCalledOnce();
  });
});
