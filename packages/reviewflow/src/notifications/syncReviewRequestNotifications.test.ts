import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { Notification, ReviewflowPr } from "@reviewflow/core";
import type { TestMongoStores } from "@reviewflow/core/tests";
import { createTestMongoStores } from "@reviewflow/core/tests";
import type { AppContext } from "../context/AppContext.ts";
import type { RepoContext } from "../context/repoContext.ts";
import { createEmptyReviews } from "../events/pr-handlers/utils/groupReviewsWithState.ts";
import type {
  ReviewRequestsPayload,
  ReviewRequestsPullRequest,
} from "./syncReviewRequestNotifications.ts";
import { syncReviewRequestNotifications } from "./syncReviewRequestNotifications.ts";

const author = { id: 1, login: "author", type: "User" };
const jane = { id: 10, login: "jane", type: "User" };
const bob = { id: 11, login: "bob", type: "User" };
const copilot = { id: 12, login: "copilot[bot]", type: "Bot" };
const web = { id: 100, name: "web" };
const api = { id: 101, name: "api" };

const openPullRequest: ReviewRequestsPullRequest = {
  number: 30,
  title: "feat: ship it",
  html_url: "https://github.com/reviewflow/api/pull/30",
  user: author,
  draft: false,
  closed_at: null,
  merged_at: null,
};

interface Step {
  reviewers?: (typeof jane)[];
  teams?: (typeof web)[];
  pullRequest?: Partial<ReviewRequestsPullRequest>;
  payload?: ReviewRequestsPayload;
  reviewed?: { id: number; login: string; endedAt?: Date | null }[];
}

describe("syncReviewRequestNotifications", () => {
  let stores: TestMongoStores;
  const teamMembers = new Map([
    [web.id, [jane, bob, author]],
    [api.id, [jane]],
  ]);
  const slack = {
    mention: ({ login }: { login: string }) => `@${login}`,
    postMessage: vi.fn(),
    updateMessage: vi.fn(),
    addReaction: vi.fn(),
    updateHome: vi.fn(),
  };

  const sync = ({
    reviewers = [],
    teams = [],
    pullRequest = {},
    payload = { action: "labeled", sender: author },
    reviewed = [],
  }: Step = {}): Promise<void> =>
    syncReviewRequestNotifications({
      appContext: { mongoStores: stores } as unknown as AppContext,
      repoContext: {
        accountEmbed: { id: 5, login: "reviewflow", type: "Organization" },
        repoEmbed: { id: 6, name: "api" },
        repoFullName: "reviewflow/api",
        getMembersForTeams: ([teamId]: number[]) =>
          Promise.resolve(teamMembers.get(teamId!) ?? []),
        slack,
      } as unknown as RepoContext,
      pullRequest: { ...openPullRequest, ...pullRequest },
      payload,
      reviewflowPr: {
        _id: "pr-id",
        reviews: {
          ...createEmptyReviews(),
          reviewRequested: reviewers,
          teamReviewRequested: teams,
          reviewed,
        },
      } as unknown as ReviewflowPr,
    });

  const requestedByAuthor = (reviewer: typeof jane): ReviewRequestsPayload => ({
    action: "review_requested",
    sender: author,
    requested_reviewer: reviewer,
  });

  const requestJane = (): Promise<void> =>
    sync({ reviewers: [jane], payload: requestedByAuthor(jane) });

  const submitReview = (state: string): Promise<void> =>
    sync({
      payload: { action: "submitted", sender: jane, review: { state } },
    });

  const readStored = (): Promise<Notification[]> =>
    stores.notifications.findAll({}, { "recipient.id": 1 });

  beforeAll(async () => {
    stores = await createTestMongoStores();
  });

  afterAll(async () => {
    await stores.dispose();
  });

  beforeEach(async () => {
    await stores.notifications.deleteMany({});
    vi.clearAllMocks();
    let sent = 0;
    slack.postMessage.mockImplementation((category, user) =>
      Promise.resolve({ ts: `ts-${++sent}`, channel: "D1", user }),
    );
  });

  it("stores what the webapp offers the recipient, and follows its changes", async () => {
    await requestJane();
    expect(await readStored()).toEqual([
      expect.objectContaining({ reviewProgress: "none", canDecline: true }),
    ]);

    await sync({
      reviewers: [jane],
      teams: [web],
      reviewed: [{ ...jane, endedAt: new Date("2026-02-01T09:00:00Z") }],
    });
    expect(await readStored()).toEqual([
      expect.objectContaining({
        recipient: jane,
        teamIds: [],
        reviewProgress: "decided",
        canDecline: false,
      }),
      expect.objectContaining({
        recipient: bob,
        reviewProgress: "none",
        canDecline: false,
      }),
    ]);
  });

  it("writes nothing on an event that changes nothing", async () => {
    await requestJane();
    const write = vi.spyOn(stores.notifications, "partialUpdateOne");

    await sync({ reviewers: [jane] });

    expect(write).not.toHaveBeenCalled();
    write.mockRestore();
  });

  it("notifies a requested reviewer once", async () => {
    await requestJane();
    await requestJane();
    await sync({ reviewers: [jane] });

    expect(slack.postMessage).toHaveBeenCalledExactlyOnceWith(
      "pr-review",
      jane,
      { text: expect.stringContaining("@author requests your review on") },
      [],
    );
    expect(await readStored()).toEqual([
      expect.objectContaining({
        status: "todo",
        pr: { id: "pr-id", number: 30, title: "feat: ship it" },
        recipient: jane,
        requestedBy: { id: author.id, login: author.login },
        slack: expect.objectContaining({ channel: "D1", ts: "ts-1" }),
      }),
    ]);
  });

  it.each([
    ["a first request", [], "start-review?prId=pr-id|Start the review>"],
    [
      "someone else's review",
      [{ id: bob.id, login: jane.login, endedAt: new Date("2026-12-01") }],
      "start-review?prId=pr-id|Start the review>",
    ],
    [
      "a request after they only commented",
      [{ id: jane.id, login: jane.login }],
      "start-review?prId=pr-id|Start the review>",
    ],
    [
      // as read back from mongo, which stores an undefined date as null
      "a request after a comment read from the store",
      [{ id: jane.id, login: jane.login, endedAt: null }],
      "start-review?prId=pr-id|Start the review>",
    ],
    [
      "a request after their decision, under a former login",
      [{ id: jane.id, login: "jane-before", endedAt: new Date("2026-12-01") }],
      "/pr/reviewflow/api/30?tab=review&scope=since|Review changes>",
    ],
  ])("links %s to its page", async (_name, reviewed, link) => {
    await sync({
      reviewers: [jane],
      payload: requestedByAuthor(jane),
      reviewed,
    });

    expect(slack.postMessage).toHaveBeenCalledExactlyOnceWith(
      "pr-review",
      jane,
      { text: expect.stringContaining(link) },
      [],
    );
  });

  it("strikes the message once reviewed", async () => {
    await requestJane();
    await submitReview("approved");

    expect(slack.updateMessage).toHaveBeenCalledExactlyOnceWith(
      jane,
      "ts-1",
      "D1",
      { text: expect.stringMatching(/^~:eyes:.*~\n> ~feat: ship it~$/) },
    );
    expect(slack.addReaction).toHaveBeenCalledWith(
      jane,
      "ts-1",
      "D1",
      "white_check_mark",
    );
    expect(await readStored()).toEqual([
      expect.objectContaining({
        status: "done",
        doneReason: "reviewed",
        doneAt: expect.any(Date),
      }),
    ]);
  });

  it.each([
    ["merged", { merged_at: "2026-12-01", closed_at: "2026-12-01" }, "rocket"],
    ["closed", { closed_at: "2026-12-01" }, "wastebasket"],
    ["draft", { draft: true }, "ghost"],
  ])(
    "ends a request still listed once the pull request is %s",
    async (reason, pullRequest, reaction) => {
      await requestJane();
      await sync({ reviewers: [jane], pullRequest });

      expect(slack.updateMessage).toHaveBeenCalledOnce();
      expect(slack.addReaction).toHaveBeenCalledWith(
        jane,
        "ts-1",
        "D1",
        reaction,
      );
      expect(await readStored()).toEqual([
        expect.objectContaining({ status: "done", doneReason: reason }),
      ]);
    },
  );

  it("keeps a started review to do, with its message", async () => {
    await requestJane();
    await submitReview("commented");
    slack.updateMessage.mockClear();
    await sync({
      reviewers: [jane],
      payload: { ...requestedByAuthor(jane), sender: jane },
    });

    expect(slack.postMessage).toHaveBeenCalledOnce();
    expect(slack.updateMessage).toHaveBeenCalledExactlyOnceWith(
      jane,
      "ts-1",
      "D1",
      { text: expect.stringMatching(/^:eyes:/) },
    );
    const [stored] = await readStored();
    expect(stored).toMatchObject({ status: "todo" });
    expect(stored).not.toHaveProperty("doneAt");
    expect(stored).not.toHaveProperty("doneReason");
  });

  it("sends a new message when the pull request is ready again", async () => {
    await requestJane();
    await sync({ reviewers: [jane], pullRequest: { draft: true } });
    await sync({
      reviewers: [jane],
      payload: { action: "ready_for_review", sender: author },
    });

    expect(slack.postMessage).toHaveBeenCalledTimes(2);
    expect(await readStored()).toEqual([
      expect.objectContaining({
        status: "todo",
        slack: expect.objectContaining({ ts: "ts-2" }),
      }),
    ]);
  });

  it("asks each member of a team once, whatever the number of teams", async () => {
    await sync({
      teams: [web, api],
      payload: { action: "ready_for_review", sender: author },
    });

    expect(slack.postMessage).toHaveBeenCalledTimes(2);
    expect(slack.postMessage).toHaveBeenCalledWith(
      "pr-review",
      jane,
      { text: expect.stringContaining("your team _web_, _api_ review") },
      [web.id, api.id],
    );
    expect(await readStored()).toEqual([
      expect.objectContaining({ recipient: jane, teamIds: [web.id, api.id] }),
      expect.objectContaining({ recipient: bob, teamIds: [web.id] }),
    ]);
  });

  it("replaces the message of a team request by one asking by name", async () => {
    await sync({
      teams: [api],
      payload: {
        action: "review_requested",
        sender: author,
        requested_team: api,
      },
    });
    await sync({
      reviewers: [jane],
      teams: [api],
      payload: requestedByAuthor(jane),
    });

    expect(slack.postMessage).toHaveBeenCalledTimes(2);
    expect(slack.updateMessage).toHaveBeenCalledExactlyOnceWith(
      jane,
      "ts-1",
      "D1",
      { text: expect.stringMatching(/^~/) },
    );
    expect(await readStored()).toEqual([
      expect.objectContaining({
        teamIds: [],
        slack: expect.objectContaining({ ts: "ts-2" }),
      }),
    ]);
  });

  it("lists a request found without its event, without a message", async () => {
    await sync({ reviewers: [jane, author, copilot] });

    expect(slack.postMessage).not.toHaveBeenCalled();
    const stored = await readStored();
    expect(stored).toEqual([
      expect.objectContaining({ recipient: jane, status: "todo" }),
    ]);
    expect(stored[0]).not.toHaveProperty("requestedBy");
  });

  it("completes a request found before its event with who asks", async () => {
    await sync({
      reviewers: [jane],
      payload: { action: "opened", sender: author },
    });
    await requestJane();

    expect(slack.postMessage).toHaveBeenCalledOnce();
    expect(await readStored()).toEqual([
      expect.objectContaining({
        status: "todo",
        requestedBy: { id: author.id, login: author.login },
        slack: expect.objectContaining({ ts: "ts-1" }),
      }),
    ]);
  });

  it("lists a request slack could not deliver", async () => {
    slack.postMessage.mockResolvedValue(null);
    await requestJane();

    const [stored] = await readStored();
    expect(stored).toMatchObject({ status: "todo" });
    expect(stored).not.toHaveProperty("slack");
  });

  it("follows the title of the pull request", async () => {
    await requestJane();
    await sync({ reviewers: [jane], pullRequest: { title: "feat: renamed" } });

    expect(await readStored()).toEqual([
      expect.objectContaining({
        pr: { id: "pr-id", number: 30, title: "feat: renamed" },
      }),
    ]);
  });

  describe("decline link", () => {
    const declineLink =
      / · <[^|]*\/decline-review\?prId=pr-id\|Decline>\n> feat: ship it$/;

    const teamRequest = (action: string, team: typeof web) => ({
      action,
      sender: author,
      requested_team: team,
    });

    it("is the last link for someone asked by name only", async () => {
      await requestJane();

      expect(slack.postMessage).toHaveBeenCalledExactlyOnceWith(
        "pr-review",
        jane,
        { text: expect.stringMatching(declineLink) },
        [],
      );
    });

    it.each([
      ["by name and through their team", [jane], requestedByAuthor(jane)],
      ["through their team only", [], teamRequest("review_requested", api)],
    ])(
      "is left out for someone asked %s",
      async (_name, reviewers, payload) => {
        await sync({ reviewers, teams: [api], payload });

        expect(slack.postMessage).toHaveBeenCalledExactlyOnceWith(
          "pr-review",
          jane,
          { text: expect.not.stringContaining("Decline") },
          expect.anything(),
        );
      },
    );

    it("follows the request of their team, made then removed", async () => {
      await requestJane();
      await sync({
        reviewers: [jane],
        teams: [api],
        payload: teamRequest("review_requested", api),
      });

      expect(slack.updateMessage).toHaveBeenCalledExactlyOnceWith(
        jane,
        "ts-1",
        "D1",
        { text: expect.not.stringContaining("Decline") },
      );

      slack.updateMessage.mockClear();
      await sync({
        reviewers: [jane],
        payload: teamRequest("review_request_removed", api),
      });

      expect(slack.updateMessage).toHaveBeenCalledExactlyOnceWith(
        jane,
        "ts-1",
        "D1",
        { text: expect.stringMatching(declineLink) },
      );
      expect(slack.postMessage).toHaveBeenCalledOnce();
      expect(await readStored()).toEqual([
        expect.objectContaining({
          slack: expect.objectContaining({
            message: { text: expect.stringMatching(declineLink) },
          }),
        }),
      ]);
    });

    it("edits no message for the request of a team they are not in", async () => {
      await sync({ reviewers: [bob], payload: requestedByAuthor(bob) });
      await sync({
        reviewers: [bob],
        teams: [api],
        payload: teamRequest("review_requested", api),
      });

      expect(slack.updateMessage).not.toHaveBeenCalled();
    });
  });
});
