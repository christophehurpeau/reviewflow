/**
 * Times the pull request stats pipelines on a seeded mongod, with the indexes
 * `mongoInit` creates: the numbers of docs/pr-stats-tracking.md.
 *
 * Usage (from the repository root, `@reviewflow/modules` built):
 *   pnpm --filter @reviewflow/modules run build
 *   node packages/core/scripts/bench-pr-stats.ts [mongodb://host:port]
 *
 * Without a uri it starts its own mongod (`MONGOMS_VERSION`, 7.0.37 by
 * default, as the tests). It only ever touches the `bench_pr_stats` database,
 * which it drops before and after.
 *
 * Seeded: 125 000 pull requests of about 2.4 kB over 12 months, 100 000 of
 * them in one org of 100 people (10 of them bots) and 30 repositories.
 */

/* oxlint-disable no-console -- this is a cli script, its output is the point */

import { randomBytes } from "node:crypto";
import { argv, env } from "node:process";
// eslint-disable-next-line import-x/no-extraneous-dependencies -- the root devDependency the tests start their mongod with
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoInit from "../src/mongo.ts";
import {
  buildMergedPrFactsPipeline,
  readMergedPrFacts,
} from "../src/prs/mergedPrFacts.ts";
import { toPrCycleTimes } from "../src/prs/prCycleTimes.ts";
import { buildPrStatsPipelines, readPrStats } from "../src/prs/prStats.ts";
import type {
  PrStatsPipeline,
  PrStatsReadParams,
  ResolvedPrStatsScope,
} from "../src/prs/prStatsPipeline.ts";
import { getRawPrsCollection } from "../src/prs/prsCollection.ts";
import { readReviewLoad } from "../src/prs/reviewLoad.ts";
import { createAccountDelayMeasure } from "../src/prs/statsAccounts.ts";
import { toFlowDatesSet } from "../src/prs/statsWeeks.ts";

const database = "bench_pr_stats";
const dayMs = 24 * 60 * 60 * 1000;
const now = Date.now();
const seededRangeMs = 365 * dayMs;
const runsPerCase = 9;
const insertBatchSize = 2000;

interface SeededAccount {
  id: number;
  prs: number;
  repos: number;
  users: number;
}

const largeOrg: SeededAccount = { id: 1, prs: 100_000, repos: 30, users: 100 };
const accounts: SeededAccount[] = [
  largeOrg,
  { id: 2, prs: 25_000, repos: 15, users: 40 },
];

const toRepoId = (account: SeededAccount, index: number): number =>
  account.id * 1000 + index;
const toUserId = (account: SeededAccount, index: number): number =>
  account.id * 100_000 + index;

// seeded, so two runs time the same collection
let seed = 7;
const random = (): number => {
  seed = (seed * 1_664_525 + 1_013_904_223) % 4_294_967_296;
  return seed / 4_294_967_296;
};
const pick = (count: number): number => Math.floor(random() * count);

const createPr = (
  account: SeededAccount,
  number: number,
): Record<string, unknown> => {
  const createdAt = new Date(now - random() * seededRangeMs);
  const roll = random();
  const isClosed = roll < 0.95;
  const closedAt = isClosed
    ? new Date(Math.min(now, createdAt.getTime() + random() * 5 * dayMs))
    : undefined;
  const elapsedMs = (closedAt?.getTime() ?? now) - createdAt.getTime();
  const reviewedAt = new Date(createdAt.getTime() + elapsedMs * 0.3);
  const approvedAt = new Date(createdAt.getTime() + elapsedMs * 0.8);
  const userIndex = pick(account.users);
  const repoId = toRepoId(account, pick(account.repos));

  return {
    _id: `${account.id}_${number}`,
    account: {
      id: account.id,
      login: `org-${account.id}`,
      type: "Organization",
    },
    repo: { id: repoId, name: `org-${account.id}/repo-${repoId}` },
    pr: { number },
    title: `feat: something ${number}`,
    isDraft: false,
    isClosed,
    isMerged: roll < 0.85,
    creator: {
      id: toUserId(account, userIndex),
      login: `user-${userIndex}`,
      type: userIndex < account.users / 10 ? "Bot" : "User",
    },
    assignees: [],
    sentBackCount: pick(3),
    changesInformation: {
      changedFiles: 3,
      additions: pick(600),
      deletions: pick(200),
    },
    reviews: {
      reviewed: Array.from({ length: 1 + pick(2) }, () => {
        const reviewerIndex = pick(account.users);
        return {
          id: toUserId(account, reviewerIndex),
          login: `user-${reviewerIndex}`,
          type: "User",
          firstSubmittedAt: reviewedAt,
        };
      }),
    },
    ...toFlowDatesSet({
      createdAt,
      openedAt: createdAt,
      readyAt: createdAt,
      firstReviewedAt: reviewedAt,
      approvedAt,
      ...(closedAt ? { closedAt } : {}),
    }),
    // stands for reviews, statuses, labels, threads: random so it does not compress away
    padding: randomBytes(1500).toString("base64"),
    created: createdAt,
    updated: closedAt ?? createdAt,
  };
};

interface BenchCase {
  name: string;
  params: PrStatsReadParams;
  scope: ResolvedPrStatsScope;
}

const perWeek: PrStatsReadParams = {
  granularity: "week",
  from: new Date(now - 365 * dayMs),
  includeBots: false,
};
const perDay: PrStatsReadParams = {
  granularity: "day",
  from: new Date(now - 90 * dayMs),
  includeBots: false,
};
const everyone: ResolvedPrStatsScope = { accountIds: [largeOrg.id] };
const teamOf10: ResolvedPrStatsScope = {
  accountIds: [largeOrg.id],
  creatorIds: Array.from({ length: 10 }, (_, index) =>
    toUserId(largeOrg, 20 + index),
  ),
};
const onePerson: ResolvedPrStatsScope = {
  accountIds: accounts.map(({ id }) => id),
  creatorIds: [toUserId(largeOrg, 20)],
};

const cases: BenchCase[] = [
  { name: "org, per week, 12 months", params: perWeek, scope: everyone },
  {
    name: "org with bots, per week, 12 months",
    params: { ...perWeek, includeBots: true },
    scope: everyone,
  },
  {
    name: "3 repositories, per week, 12 months",
    params: {
      ...perWeek,
      repoIds: [3, 11, 17].map((index) => toRepoId(largeOrg, index)),
    },
    scope: everyone,
  },
  { name: "team of 10, per week, 12 months", params: perWeek, scope: teamOf10 },
  {
    name: "one person, per week, 12 months",
    params: { ...perWeek, includeBots: true },
    scope: onePerson,
  },
  { name: "org, per day, 90 days", params: perDay, scope: everyone },
  { name: "team of 10, per day, 90 days", params: perDay, scope: teamOf10 },
];

const median = (durations: number[]): number =>
  durations.toSorted((a, b) => a - b)[Math.floor(durations.length / 2)]!;

const timeMs = async (run: () => Promise<unknown>): Promise<number> => {
  const durations: number[] = [];
  for (let index = 0; index < runsPerCase; index++) {
    const start = performance.now();
    await run();
    durations.push(performance.now() - start);
  }
  return Math.round(median(durations) * 10) / 10;
};

/** at the root, or under `$cursor` when the `$group` is not pushed down */
const findExecutionStats = (explained: any): any =>
  explained.executionStats ?? explained.stages?.[0]?.$cursor?.executionStats;

const memoryServer = argv[2]
  ? undefined
  : await MongoMemoryServer.create({
      binary: { version: env.MONGOMS_VERSION || "7.0.37" },
    });
const uri = new URL(argv[2] ?? memoryServer!.getUri());

// `mongoInit` reads its connection settings from the environment
env.MONGO_HOST = uri.hostname;
env.MONGO_PORT = uri.port;
env.MONGO_DB = database;

const stores = mongoInit();
const client = await stores.connection.getConnection();
const db = client.db(database);
await db.dropDatabase();
await stores.ready;
const prs = await getRawPrsCollection(stores);

for (const account of accounts) {
  for (let first = 0; first < account.prs; first += insertBatchSize) {
    const count = Math.min(insertBatchSize, account.prs - first);
    await db.collection("prs").insertMany(
      Array.from({ length: count }, (_, index) =>
        createPr(account, first + index),
      ),
      { ordered: false },
    );
  }
}

const { version } = await db.admin().serverInfo();
const collStats = await db.command({ collStats: "prs" });
const statsIndexSizes = Object.entries<number>(collStats.indexSizes)
  .filter(([name]) => /stats\w+Week/.test(name))
  .map(([name, size]) => `${name}: ${(size / 1e6).toFixed(1)} MB`);
console.log(
  `mongod ${version}, ${collStats.count} documents of ${collStats.avgObjSize} bytes`,
);
console.log(statsIndexSizes.join("\n"));

const aggregate = ({ stages, hint }: PrStatsPipeline) =>
  prs.aggregate(stages, hint ? { hint } : {});

const measureDelay = createAccountDelayMeasure({
  accounts: accounts.map(({ id }) => ({
    accountId: id,
    publicHolidays: "FR",
    botUserIds: [],
  })),
  workingDaysOnly: true,
  from: new Date(now - 2 * seededRangeMs),
  to: new Date(now),
});

const results = [];
for (const { name, params, scope } of cases) {
  const pipelines = buildPrStatsPipelines(params, scope);
  const factsPipeline = buildMergedPrFactsPipeline(params, scope);
  const [ended, opened, facts] = await Promise.all(
    [pipelines.ended, pipelines.opened, factsPipeline].map(async (pipeline) =>
      findExecutionStats(await aggregate(pipeline).explain("executionStats")),
    ),
  );

  results.push({
    case: name,
    "ended ms": await timeMs(() => aggregate(pipelines.ended).toArray()),
    "opened ms": await timeMs(() => aggregate(pipelines.opened).toArray()),
    "both ms": await timeMs(() =>
      readPrStats({ mongoStores: stores, params, scope }),
    ),
    "cycle ms": await timeMs(async () =>
      toPrCycleTimes(
        await readMergedPrFacts({ mongoStores: stores, params, scope }),
        { granularity: params.granularity, measureDelay },
      ),
    ),
    "load ms": await timeMs(() =>
      readReviewLoad({
        mongoStores: stores,
        params,
        scope,
        statsScope: scope.creatorIds?.length === 1 ? "me" : "account",
        viewerId: toUserId(largeOrg, 20),
        botUserIds: [],
      }),
    ),
    "ended keys": ended.totalKeysExamined,
    "ended docs": ended.totalDocsExamined,
    "opened keys": opened.totalKeysExamined,
    "opened docs": opened.totalDocsExamined,
    "facts docs": facts.totalDocsExamined,
  });
}
console.table(results);

await db.dropDatabase();
await stores.connection.close();
await memoryServer?.stop();
