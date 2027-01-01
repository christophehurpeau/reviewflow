import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TestMongoStores } from "@reviewflow/core/tests";
import { createTestMongoStores } from "@reviewflow/core/tests";
import { createEmptyReviews } from "../events/pr-handlers/utils/groupReviewsWithState.ts";
import { backfillReviewRequestNotifications } from "./backfillReviewRequestNotifications.ts";

const account = { id: 1, login: "reviewflow", type: "Organization" as const };
const org = { id: 1, login: "reviewflow" };
const web = { id: 100, name: "web", slug: "web" };
const jane = { id: 10, login: "jane", type: "User" };
const openedAt = new Date("2026-12-01T10:00:00Z");

describe("backfillReviewRequestNotifications", () => {
  let stores: TestMongoStores;

  const insertPr = (
    number: number,
    { isClosed = false, isTeamRequest = false } = {},
  ) =>
    stores.prs.insertOne({
      account,
      repo: { id: 2, name: "api" },
      pr: { number },
      commentId: number,
      title: `PR ${number}`,
      isDraft: false,
      isClosed,
      assignees: [],
      flowDates: { createdAt: openedAt, openedAt },
      reviews: {
        ...createEmptyReviews(),
        ...(isTeamRequest
          ? { teamReviewRequested: [web] }
          : { reviewRequested: [jane] }),
      },
    });

  beforeAll(async () => {
    stores = await createTestMongoStores();
    await stores.orgMembers.insertOne({
      _id: "1_11",
      org,
      user: { id: 11, login: "bob" },
      teams: [web],
    });
    await insertPr(1);
    await insertPr(2, { isTeamRequest: true });
    await insertPr(3, { isClosed: true });
  });

  afterAll(async () => {
    await stores.dispose();
  });

  it("writes nothing in a dry run", async () => {
    expect(
      await backfillReviewRequestNotifications({
        mongoStores: stores,
        dryRun: true,
      }),
    ).toEqual({ pullRequests: 2, notifications: 0 });
    expect(await stores.notifications.count()).toBe(0);
  });

  it("writes the pending requests, dated from the opening, once", async () => {
    const write = () =>
      backfillReviewRequestNotifications({
        mongoStores: stores,
        dryRun: false,
      });

    expect(await write()).toEqual({ pullRequests: 2, notifications: 2 });
    expect(await write()).toEqual({ pullRequests: 2, notifications: 0 });

    const stored = await stores.notifications.findAll({}, { "pr.number": 1 });
    expect(stored).toEqual([
      expect.objectContaining({
        recipient: jane,
        teamIds: [],
        notifiedAt: openedAt,
      }),
      expect.objectContaining({
        recipient: expect.objectContaining({ id: 11 }),
        teamIds: [web.id],
        notifiedAt: openedAt,
      }),
    ]);
  });

  it("fills what the notifications stored before lack", async () => {
    const [stored] = await stores.notifications.findAll({ "pr.number": 1 });
    await stores.notifications.partialUpdateOne(stored!, {
      $unset: { reviewProgress: true, canDecline: true },
    });

    expect(
      await backfillReviewRequestNotifications({
        mongoStores: stores,
        dryRun: false,
      }),
    ).toEqual({ pullRequests: 2, notifications: 1 });
    expect(await stores.notifications.findAll({ "pr.number": 1 })).toEqual([
      expect.objectContaining({ reviewProgress: "none", canDecline: true }),
    ]);
  });
});
