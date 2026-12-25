import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ReviewflowPr } from "@reviewflow/core";
import { toStatsWeeks } from "@reviewflow/core";
import type { TestMongoStores } from "@reviewflow/core/tests";
import { createTestMongoStores } from "@reviewflow/core/tests";
import { backfillPrStatsWeeks } from "./backfillPrStatsWeeks.ts";

interface StoredFields {
  flowDates?: Record<string, Date | null>;
  statsOpenedWeek?: Date | null;
  statsEndedWeek?: Date | null;
  /** the nested shape of a version that never shipped */
  statsWeeks?: Record<string, Date>;
}

type StoredWeeks = Pick<ReviewflowPr, "statsEndedWeek" | "statsOpenedWeek">;

const updated = new Date("2026-11-01T08:00:00Z");
// a Sunday then a Wednesday: two different weeks
const createdAt = new Date("2026-11-29T23:30:00Z");
const closedAt = new Date("2026-12-09T18:00:00Z");
const openedWeek = new Date("2026-11-23T00:00:00Z");
const endedWeek = new Date("2026-12-07T00:00:00Z");
const wrongWeek = new Date("2026-01-05T00:00:00Z");

const weeksOf = ({ statsOpenedWeek, statsEndedWeek }: ReviewflowPr) => ({
  statsOpenedWeek,
  statsEndedWeek,
});

describe("backfillPrStatsWeeks", () => {
  let stores: TestMongoStores;

  const insertPr = (number: number, fields: StoredFields) =>
    stores.db.collection("prs").insertOne({
      _id: `pr-${number}` as any,
      account: { id: 1, login: "reviewflow", type: "Organization" },
      repo: { id: 2, name: "api" },
      pr: { number },
      updated,
      ...fields,
    });

  const readPr = async (number: number): Promise<ReviewflowPr> => {
    const pr = await stores.prs.findByKey(`pr-${number}`);
    return pr!;
  };

  const readWeeks = async (numbers: number[]): Promise<StoredWeeks[]> => {
    const prs = await Promise.all(numbers.map(readPr));
    return prs.map(weeksOf);
  };

  beforeAll(async () => {
    stores = await createTestMongoStores();
  });

  beforeEach(async () => {
    await stores.db.collection("prs").deleteMany({});
  });

  afterAll(async () => {
    await stores.dispose();
  });

  it("fills an open and a closed document that have no weeks", async () => {
    await insertPr(1, { flowDates: { createdAt, closedAt: null } });
    await insertPr(2, { flowDates: { createdAt, closedAt } });

    const report = await backfillPrStatsWeeks({
      mongoStores: stores,
      dryRun: false,
    });

    expect(report).toEqual({ outdated: 2, updated: 2 });
    const [open, closed] = await Promise.all([readPr(1), readPr(2)]);
    expect(open.statsOpenedWeek).toEqual(openedWeek);
    expect(open).not.toHaveProperty("statsEndedWeek");
    expect(weeksOf(closed)).toEqual({
      statsOpenedWeek: openedWeek,
      statsEndedWeek: endedWeek,
    });
  });

  it("gives the weeks the handlers write", async () => {
    await insertPr(1, { flowDates: { createdAt, closedAt } });

    await backfillPrStatsWeeks({ mongoStores: stores, dryRun: false });

    expect(weeksOf(await readPr(1))).toEqual(
      toStatsWeeks({ createdAt, closedAt }),
    );
  });

  it("fixes weeks that disagree with the dates", async () => {
    await insertPr(1, {
      flowDates: { createdAt, closedAt },
      statsOpenedWeek: wrongWeek,
      statsEndedWeek: endedWeek,
    });
    await insertPr(2, {
      flowDates: { createdAt, closedAt },
      statsOpenedWeek: openedWeek,
      statsEndedWeek: wrongWeek,
    });
    // closed after the deploy and before the backfill: only the ending week was written
    await insertPr(3, {
      flowDates: { createdAt, closedAt },
      statsEndedWeek: endedWeek,
    });
    await insertPr(4, {
      flowDates: { createdAt },
      statsOpenedWeek: openedWeek,
      statsEndedWeek: endedWeek,
    });

    const report = await backfillPrStatsWeeks({
      mongoStores: stores,
      dryRun: false,
    });

    expect(report).toEqual({ outdated: 4, updated: 4 });
    expect(await readWeeks([1, 2, 3, 4])).toEqual([
      { statsOpenedWeek: openedWeek, statsEndedWeek: endedWeek },
      { statsOpenedWeek: openedWeek, statsEndedWeek: endedWeek },
      { statsOpenedWeek: openedWeek, statsEndedWeek: endedWeek },
      { statsOpenedWeek: openedWeek, statsEndedWeek: undefined },
    ]);
    expect(await readPr(4)).not.toHaveProperty("statsEndedWeek");
  });

  it("removes an ending week stored as null", async () => {
    await insertPr(1, {
      flowDates: { createdAt },
      statsOpenedWeek: openedWeek,
      statsEndedWeek: null,
    });

    const report = await backfillPrStatsWeeks({
      mongoStores: stores,
      dryRun: false,
    });

    expect(report).toEqual({ outdated: 1, updated: 1 });
    expect(await readPr(1)).not.toHaveProperty("statsEndedWeek");
  });

  it("removes the weeks of a document without an opening date", async () => {
    await insertPr(1, { statsOpenedWeek: openedWeek });
    await insertPr(2, {
      flowDates: { closedAt },
      statsEndedWeek: endedWeek,
    });

    await backfillPrStatsWeeks({ mongoStores: stores, dryRun: false });

    const prs = await Promise.all([readPr(1), readPr(2)]);
    prs.forEach((pr) => {
      expect(pr).not.toHaveProperty("statsOpenedWeek");
      expect(pr).not.toHaveProperty("statsEndedWeek");
    });
  });

  it("replaces weeks left nested by the top-level ones", async () => {
    await insertPr(1, {
      flowDates: { createdAt, closedAt },
      statsWeeks: { opened: openedWeek, ended: endedWeek },
    });
    // already filled since: only the leftover is to remove
    await insertPr(2, {
      flowDates: { createdAt },
      statsOpenedWeek: openedWeek,
      statsWeeks: { opened: openedWeek },
    });
    await insertPr(3, { statsWeeks: { opened: openedWeek } });

    const report = await backfillPrStatsWeeks({
      mongoStores: stores,
      dryRun: false,
    });

    expect(report).toEqual({ outdated: 3, updated: 3 });
    expect(await readWeeks([1, 2, 3])).toEqual([
      { statsOpenedWeek: openedWeek, statsEndedWeek: endedWeek },
      { statsOpenedWeek: openedWeek, statsEndedWeek: undefined },
      { statsOpenedWeek: undefined, statsEndedWeek: undefined },
    ]);
    const prs = await Promise.all([1, 2, 3].map(readPr));
    prs.forEach((pr) => {
      expect(pr).not.toHaveProperty("statsWeeks");
    });
  });

  it("leaves alone a document that agrees, and one without flow dates", async () => {
    await insertPr(1, {
      flowDates: { createdAt, closedAt },
      statsOpenedWeek: openedWeek,
      statsEndedWeek: endedWeek,
    });
    await insertPr(2, {});

    const report = await backfillPrStatsWeeks({
      mongoStores: stores,
      dryRun: false,
    });

    expect(report).toEqual({ outdated: 0, updated: 0 });
    expect(await readPr(2)).not.toHaveProperty("statsOpenedWeek");
  });

  it("counts without writing in a dry run", async () => {
    await insertPr(1, { flowDates: { createdAt, closedAt } });
    await insertPr(2, {
      flowDates: { createdAt },
      statsOpenedWeek: openedWeek,
    });
    await insertPr(3, {
      flowDates: { createdAt },
      statsOpenedWeek: openedWeek,
      statsWeeks: { opened: openedWeek },
    });

    const report = await backfillPrStatsWeeks({
      mongoStores: stores,
      dryRun: true,
    });

    expect(report).toEqual({ outdated: 2, updated: 0 });
    expect(await readPr(1)).not.toHaveProperty("statsOpenedWeek");
    expect(await readPr(3)).toHaveProperty("statsWeeks");
  });

  it("changes nothing when run again", async () => {
    await insertPr(1, { flowDates: { createdAt, closedAt: null } });
    await insertPr(2, {
      flowDates: { createdAt, closedAt },
      statsEndedWeek: endedWeek,
    });
    await insertPr(3, {
      flowDates: { createdAt, closedAt },
      statsWeeks: { opened: openedWeek, ended: endedWeek },
    });
    await backfillPrStatsWeeks({ mongoStores: stores, dryRun: false });
    const afterFirstRun = await Promise.all([1, 2, 3].map(readPr));

    const report = await backfillPrStatsWeeks({
      mongoStores: stores,
      dryRun: false,
    });

    expect(report).toEqual({ outdated: 0, updated: 0 });
    expect(await Promise.all([1, 2, 3].map(readPr))).toEqual(afterFirstRun);
  });

  it("does not touch `updated`", async () => {
    await insertPr(1, { flowDates: { createdAt, closedAt } });

    await backfillPrStatsWeeks({ mongoStores: stores, dryRun: false });

    const pr = await readPr(1);
    expect(pr.statsOpenedWeek).toBeDefined();
    expect(pr.updated).toEqual(updated);
  });
});
