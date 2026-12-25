import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { TestMongoStores } from "@reviewflow/core/tests";
import { createTestMongoStores } from "@reviewflow/core/tests";
import nock from "nock";
import { ProbotOctokit } from "probot";
import type { BackfillPrFactsReport } from "./backfillPrFacts.ts";
import { backfillPrFacts } from "./backfillPrFacts.ts";

const account = { id: 1, login: "reviewflow", type: "Organization" };
const repositoryId = 2;
const installationId = 7;
const jane = {
  id: 10,
  login: "jane",
  type: "User",
  avatar_url: "https://avatars/jane",
};
const renovate = {
  id: 11,
  login: "renovate[bot]",
  type: "Bot",
  avatar_url: "https://avatars/renovate",
};

const createdAt = new Date("2026-06-03T10:00:00Z");
const closedAt = new Date("2026-06-10T10:00:00Z");
const openedWeek = new Date("2026-06-01T00:00:00Z");
const endedWeek = new Date("2026-06-08T00:00:00Z");
const updated = new Date("2026-06-11T08:00:00Z");

const emptyCounts = {
  creators: 0,
  flowDates: 0,
  closings: 0,
  missedClosings: 0,
  skipped: 0,
};

const listed = (number: number, fields: object = {}) => ({
  number,
  user: jane,
  draft: false,
  created_at: createdAt.toISOString(),
  closed_at: closedAt.toISOString(),
  merged_at: closedAt.toISOString(),
  base: { repo: { id: repositoryId } },
  ...fields,
});

/** a document that lacks nothing */
const completeFields = {
  creator: jane,
  isClosed: true,
  isMerged: true,
  flowDates: { createdAt, openedAt: createdAt, closedAt },
  statsOpenedWeek: openedWeek,
  statsEndedWeek: endedWeek,
};

describe("backfillPrFacts", () => {
  let stores: TestMongoStores;
  const octokit = new ProbotOctokit({
    auth: { token: "test" },
    retry: { enabled: false },
    throttle: { enabled: false },
  });
  const auth = vi.fn(() => Promise.resolve(octokit));

  const collection = (name: string) =>
    stores.db.collection<{ _id: number | string; [key: string]: unknown }>(
      name,
    );

  const insertPr = (number: number, fields: object = {}) =>
    collection("prs").insertOne({
      _id: `pr-${number}`,
      account,
      repo: { id: repositoryId, name: "api" },
      pr: { number },
      updated,
      ...completeFields,
      ...fields,
    });

  const readPr = (number: number) =>
    collection("prs").findOne({ _id: `pr-${number}` });

  const mockPage = (
    page: number,
    pullRequests: object[],
    headers: Record<string, string> = {},
  ) =>
    nock("https://api.github.com")
      .get("/repos/reviewflow/api/pulls")
      .query({
        state: "all",
        sort: "created",
        direction: "desc",
        per_page: 100,
        page,
      })
      .reply(200, pullRequests, headers);

  const run = (dryRun = false): Promise<BackfillPrFactsReport[]> =>
    backfillPrFacts({ mongoStores: stores, auth, dryRun });

  beforeAll(async () => {
    stores = await createTestMongoStores();
  });

  afterAll(async () => {
    await stores.dispose();
  });

  beforeEach(async () => {
    auth.mockClear();
    nock.disableNetConnect();
    await Promise.all(
      ["prs", "orgs", "repositories"].map((name) =>
        collection(name).deleteMany({}),
      ),
    );
    await collection("orgs").insertOne({
      _id: account.id,
      login: account.login,
      installationId,
    });
    await collection("repositories").insertOne({
      _id: repositoryId,
      account,
      fullName: "reviewflow/api",
    });
  });

  afterEach(() => {
    expect(nock.pendingMocks()).toEqual([]);
    nock.cleanAll();
  });

  it("asks github nothing when no document lacks anything", async () => {
    await insertPr(1);

    expect(await run()).toEqual([]);
    expect(auth).not.toHaveBeenCalled();
  });

  it("fills the author, bots included, and changes nothing else", async () => {
    await insertPr(1, { creator: undefined });
    await insertPr(2, { creator: null });
    mockPage(1, [listed(2, { user: renovate }), listed(1)]);
    const before = await readPr(1);

    expect(await run()).toEqual([
      {
        ...emptyCounts,
        fullName: "reviewflow/api",
        candidates: 2,
        creators: 2,
      },
    ]);
    expect(auth).toHaveBeenCalledWith(installationId);
    expect(await readPr(1)).toEqual({ ...before, creator: jane });
    expect(await readPr(2)).toMatchObject({ creator: renovate, updated });
  });

  it("fills the dates with their weeks, and removes the stray ones", async () => {
    await insertPr(1, {
      flowDates: undefined,
      statsOpenedWeek: undefined,
      statsEndedWeek: undefined,
      createdAt,
      closedAt,
    });
    mockPage(1, [listed(1)]);

    expect(await run()).toMatchObject([{ flowDates: 1 }]);
    const pr = await readPr(1);
    expect(pr).toMatchObject({
      flowDates: {
        createdAt,
        openedAt: createdAt,
        readyAt: createdAt,
        closedAt,
      },
      statsOpenedWeek: openedWeek,
      statsEndedWeek: endedWeek,
    });
    expect(pr).not.toHaveProperty("createdAt");
    expect(pr).not.toHaveProperty("closedAt");
  });

  it("fills the closing date and whether it was merged", async () => {
    await insertPr(1, {
      isMerged: undefined,
      flowDates: { createdAt, openedAt: createdAt, closedAt: null },
      statsEndedWeek: undefined,
    });
    mockPage(1, [listed(1, { merged_at: null })]);

    expect(await run()).toMatchObject([{ closings: 1 }]);
    expect(await readPr(1)).toMatchObject({
      isClosed: true,
      isMerged: false,
      flowDates: { closedAt },
      statsEndedWeek: endedWeek,
    });
  });

  it("closes an inactive document closed on github, and leaves the open one", async () => {
    const open = {
      isClosed: false,
      isMerged: undefined,
      flowDates: { createdAt, openedAt: createdAt },
      statsEndedWeek: undefined,
    };
    await insertPr(1, open);
    await insertPr(2, open);
    mockPage(1, [listed(2, { closed_at: null, merged_at: null }), listed(1)]);
    const stillOpen = await readPr(2);

    expect(await run()).toMatchObject([{ candidates: 2, missedClosings: 1 }]);
    expect(await readPr(1)).toMatchObject({
      isClosed: true,
      isMerged: true,
      flowDates: { closedAt },
      statsEndedWeek: endedWeek,
    });
    expect(await readPr(2)).toEqual(stillOpen);
  });

  it("does not look at a recent open document", async () => {
    await insertPr(1, { isClosed: false, updated: new Date() });

    expect(await run()).toEqual([]);
  });

  it("writes nothing in a dry run, and counts the same", async () => {
    await insertPr(1, { creator: undefined });
    mockPage(1, [listed(1)]);
    const before = await readPr(1);

    expect(await run(true)).toMatchObject([{ creators: 1 }]);
    expect(await readPr(1)).toEqual(before);
  });

  it("matches nothing when run again", async () => {
    await insertPr(1, { creator: undefined });
    mockPage(1, [listed(1)]);
    await run();

    expect(await run()).toEqual([]);
  });

  const page = (from: number) =>
    Array.from({ length: 100 }, (_, index) => listed(from - index));

  it("reads the pages down to the oldest document, and no further", async () => {
    await insertPr(301, { creator: undefined });
    await insertPr(152, { creator: undefined });
    mockPage(1, page(350));
    mockPage(2, page(250));

    expect(await run()).toMatchObject([{ creators: 2, skipped: 0 }]);
  });

  it("skips a document github does not list", async () => {
    await insertPr(301, { creator: undefined });
    mockPage(
      1,
      page(350).map((pullRequest) =>
        pullRequest.number === 301 ? listed(250) : pullRequest,
      ),
    );

    expect(await run()).toMatchObject([{ creators: 0, skipped: 1 }]);
  });

  it("stops the installation at half its rate limit, keeping what it wrote", async () => {
    await insertPr(1, { creator: undefined });
    await insertPr(150, { creator: undefined });
    await collection("repositories").insertOne({
      _id: 3,
      account,
      fullName: "reviewflow/web",
    });
    await collection("prs").insertOne({
      _id: "other",
      repo: { id: 3 },
      pr: { number: 1 },
      updated,
    });
    mockPage(1, page(150), {
      "x-ratelimit-limit": "5000",
      "x-ratelimit-remaining": "2499",
    });

    const error = expect.stringContaining("rate limit");
    expect(await run()).toMatchObject([
      { fullName: "reviewflow/api", creators: 1, error },
      { fullName: "reviewflow/web", creators: 0, error },
    ]);
    expect(await readPr(150)).toMatchObject({ creator: jane });
  });

  it("writes nothing from a repository that took the name", async () => {
    await insertPr(1, { creator: undefined });
    mockPage(1, [listed(1, { base: { repo: { id: 99 } } })]);

    expect(await run()).toMatchObject([
      { creators: 0, error: expect.stringContaining("another repository") },
    ]);
    const pr = await readPr(1);
    expect(pr?.creator).toBeFalsy();
  });

  it("goes on after a repository github does not answer for", async () => {
    await insertPr(1, { creator: undefined });
    nock("https://api.github.com")
      .get("/repos/reviewflow/api/pulls")
      .query(true)
      .reply(404, { message: "Not Found" });

    expect(await run()).toMatchObject([
      { creators: 0, error: expect.stringContaining("Not Found") },
    ]);
  });
});
