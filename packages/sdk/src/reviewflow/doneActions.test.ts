import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DoneAction, DoneActionsList } from "./doneActions.ts";
import {
  applyDoneActions,
  createDoneActionsStore,
  followDoneActions,
} from "./doneActions.ts";

interface Row {
  id: string;
  changesRequested?: boolean;
}

const row: Row = { id: "1", changesRequested: true };
const other: Row = { id: "2", changesRequested: true };
const scope = "every account";
const done: DoneAction = {
  prId: "1",
  action: { kind: "merge" },
  isOver: false,
  scopes: [scope],
};

const listOf = (rows: Row[] | undefined): DoneActionsList<Row> => ({
  rows,
  prIdOf: ({ id }) => id,
  apply: (item) => (item.changesRequested ? null : item),
});

/** what the list shows after each answer of the server, the action done before the first */
const showThrough = (
  answers: (Row[] | undefined)[],
  doneAction = done,
): string[][] => {
  let followed: readonly DoneAction[] = [doneAction];
  return answers.map((rows) => {
    const list = listOf(rows);
    followed = followDoneActions({ lists: [list], scope, done: followed });
    return applyDoneActions(list, followed).map(({ id }) => id);
  });
};

describe("done actions", () => {
  it("applies to its pull request only", () => {
    expect(showThrough([[row, other]])).toEqual([["2"]]);
  });

  it("holds through an answer which does not have it yet", () => {
    expect(
      showThrough([
        [row, other],
        [{ ...row }, other],
      ]),
    ).toEqual([["2"], ["2"]]);
  });

  it("ends once the row went, which then shows when it is back", () => {
    expect(showThrough([[row, other], [other], [{ ...row }, other]])).toEqual([
      ["2"],
      ["2"],
      ["1", "2"],
    ]);
  });

  it("ends once the row shows the effect, and asked again shows", () => {
    expect(
      showThrough([
        [row],
        [{ id: "1" }],
        [{ id: "1", changesRequested: true }],
      ]),
    ).toEqual([[], ["1"], ["1"]]);
  });

  it("is over at once when the server was faster than the answer", () => {
    expect(showThrough([[other], [row, other]])).toEqual([["2"], ["1", "2"]]);
  });

  it("does not take a list not read yet for the row gone", () => {
    expect(showThrough([undefined, [row], undefined, [row]])).toEqual([
      [],
      [],
      [],
      [],
    ]);
  });

  it("does not take a list which never had the row for the row gone", () => {
    const doneElsewhere = { ...done, scopes: ["another account"] };

    expect(showThrough([[other], [row, other]], doneElsewhere)).toEqual([
      ["2"],
      ["2"],
    ]);
    expect(
      showThrough([[row, other], [other], [row, other]], doneElsewhere),
    ).toEqual([["2"], ["2"], ["1", "2"]]);
  });

  it("waits for every list the pull request is in", () => {
    const shown = listOf([{ id: "1" }]);
    const follow = (lists: DoneActionsList<Row>[]) =>
      followDoneActions({ lists, scope, done: [done] })[0]!.isOver;

    expect(follow([shown, listOf([row])])).toBe(false);
    expect(follow([shown, listOf(undefined)])).toBe(false);
    expect(follow([shown, listOf([])])).toBe(true);
  });

  it("gives the same actions back when nothing moved", () => {
    const actions = [done, { ...done, isOver: true }];

    expect(
      followDoneActions({ lists: [listOf([row])], scope, done: actions }),
    ).toBe(actions);
  });

  it("gives the same object back for a row it changed", () => {
    const list: DoneActionsList<Row> = {
      ...listOf([row]),
      apply: (item) => ({ ...item, changesRequested: false }),
    };
    const again = { ...done, action: { ...done.action } };

    const [changed] = applyDoneActions(list, [done]);
    expect(applyDoneActions(list, [done])[0]).toBe(changed);
    expect(applyDoneActions(list, [again])[0]).not.toBe(changed);
  });
});

describe("createDoneActionsStore", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("forgets each action by itself after a while", () => {
    const store = createDoneActionsStore({ lifetimeMs: 1000 });
    const listener = vi.fn();
    store.subscribe(listener);

    store.record("1", { kind: "merge" }, scope);
    vi.advanceTimersByTime(600);
    store.record("2", { kind: "decline" }, scope);
    expect(store.get().map(({ prId }) => prId)).toEqual(["1", "2"]);

    vi.advanceTimersByTime(400);
    expect(store.get().map(({ prId }) => prId)).toEqual(["2"]);
    vi.advanceTimersByTime(600);
    expect(store.get()).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it("keeps what was followed, and what was recorded meanwhile", () => {
    const store = createDoneActionsStore({ lifetimeMs: 1000 });
    store.record("1", { kind: "merge" }, scope);
    const followed = store.get().map((item) => ({ ...item, isOver: true }));
    store.record("2", { kind: "decline" }, scope);

    store.follow(followed);

    expect(store.get()).toMatchObject([
      { prId: "1", isOver: true },
      { prId: "2", isOver: false },
    ]);
    vi.advanceTimersByTime(1000);
    expect(store.get()).toEqual([]);
  });

  it("merges what lists of two scopes found, and settles", () => {
    const store = createDoneActionsStore();
    store.record("1", { kind: "merge" }, scope);
    const followFrom = (
      listScope: string,
      rows: Row[],
      stored: readonly DoneAction[],
    ): void => {
      store.follow(
        followDoneActions({
          lists: [listOf(rows)],
          scope: listScope,
          done: stored,
        }),
      );
    };
    // both rendered from the same actions, then told what they found
    const followBoth = (rows: Row[]): readonly DoneAction[] => {
      const stored = store.get();
      followFrom("one account", rows, stored);
      followFrom("another account", rows, stored);
      return store.get();
    };

    const followed = followBoth([row]);
    expect(followed).toMatchObject([
      { isOver: false, scopes: [scope, "one account", "another account"] },
    ]);
    expect(followBoth([row])).toBe(followed);

    const stored = store.get();
    followFrom("one account", [], stored);
    followFrom("another account", [row], stored);
    expect(store.get()).toMatchObject([{ isOver: true }]);
  });
});
