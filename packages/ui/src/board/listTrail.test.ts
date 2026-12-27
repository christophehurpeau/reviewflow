import { describe, expect, test } from "vitest";
import type { PullRequestRef } from "@reviewflow/sdk";
import { areSameRefLists, listNeighbors, mergeListTrail } from "./listTrail.ts";

const pr = (number: number): PullRequestRef => ({
  ownerRepo: "reviewflow/app",
  number,
});

describe("mergeListTrail", () => {
  test("is the live list when nothing left it", () => {
    expect(mergeListTrail([pr(1), pr(2)], [pr(1), pr(2), pr(3)])).toEqual([
      pr(1),
      pr(2),
      pr(3),
    ]);
  });

  test("puts a pull request that left the list back between its neighbours", () => {
    expect(
      mergeListTrail([pr(1), pr(2), pr(3), pr(4)], [pr(1), pr(3), pr(4)]),
    ).toEqual([pr(1), pr(2), pr(3), pr(4)]);
  });

  test("keeps the first pull request first once it left", () => {
    expect(mergeListTrail([pr(1), pr(2)], [pr(2)])).toEqual([pr(1), pr(2)]);
  });

  test("keeps an arrival where the live list puts it", () => {
    expect(mergeListTrail([pr(1), pr(2)], [pr(1), pr(5), pr(2)])).toEqual([
      pr(1),
      pr(5),
      pr(2),
    ]);
  });

  test("keeps the trail when the live list emptied", () => {
    expect(mergeListTrail([pr(1), pr(2)], [])).toEqual([pr(1), pr(2)]);
  });

  test("matches the repository whatever its case", () => {
    expect(
      mergeListTrail([{ ownerRepo: "Reviewflow/App", number: 1 }], [pr(1)]),
    ).toEqual([pr(1)]);
  });
});

describe("areSameRefLists", () => {
  test("compares by value", () => {
    expect(areSameRefLists([pr(1), pr(2)], [pr(1), pr(2)])).toBe(true);
    expect(areSameRefLists([pr(1), pr(2)], [pr(2), pr(1)])).toBe(false);
    expect(areSameRefLists([pr(1)], [pr(1), pr(2)])).toBe(false);
  });
});

describe("listNeighbors", () => {
  test("reads the pull requests around the current one", () => {
    expect(listNeighbors([pr(1), pr(2), pr(3)], pr(2))).toEqual({
      previous: pr(1),
      next: pr(3),
      position: 2,
    });
  });

  test("has no previous at the start nor next at the end", () => {
    expect(listNeighbors([pr(1), pr(2)], pr(1)).previous).toBeNull();
    expect(listNeighbors([pr(1), pr(2)], pr(2)).next).toBeNull();
  });

  test("offers the first pull request when the current one is not listed", () => {
    expect(listNeighbors([pr(1), pr(2)], pr(9))).toEqual({
      previous: null,
      next: pr(1),
      position: null,
    });
  });
});
