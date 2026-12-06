import { describe, expect, it } from "vitest";
import type { HeldEntry } from "alouette";
import * as fixtures from "./fixtures.ts";
import type { BoardSection, BoardSectionHeading } from "./heldBoard.ts";
import {
  areSameBoardSectionHeadings,
  boardRowKey,
  boardRowOf,
  boardRowPlacement,
  boardSectionHeadings,
  boardSectionRows,
  buildHeldBoardGroups,
  groupEntriesByPlacement,
  isSameBoardSectionHeading,
  mergeBoardSectionHeadings,
} from "./heldBoard.ts";
import type { BoardRowInfo } from "./pull-request-row.tsx";

const [first, second] = fixtures.closedResponse.prs;
if (first === undefined || second === undefined) {
  throw new Error("the closed fixture holds two pull requests");
}

const entryOf = (
  row: BoardRowInfo,
  status: HeldEntry<BoardRowInfo>["status"] = "live",
): HeldEntry<BoardRowInfo> => ({
  key: boardRowKey(row),
  item: row,
  placement: boardRowPlacement(row),
  status,
});

const heading = (
  overrides: Partial<BoardSectionHeading> = {},
): BoardSectionHeading => ({
  groupTitle: "Attention",
  title: "Requested reviews",
  total: 2,
  loaded: 2,
  ...overrides,
});

describe("boardRowOf", () => {
  it("returns the same row for the same pull request object and bucket", () => {
    expect(boardRowOf(first, "attention", "requested-reviews")).toBe(
      boardRowOf(first, "attention", "requested-reviews"),
    );
  });

  it("returns another row once the pull request object is replaced", () => {
    expect(boardRowOf({ ...first }, "attention", "requested-reviews")).not.toBe(
      boardRowOf(first, "attention", "requested-reviews"),
    );
  });

  it("keys a pull request once per bucket it sits in", () => {
    const requested = boardRowOf(first, "attention", "requested-reviews");
    const waiting = boardRowOf(first, "in-progress", "waiting-for-review");

    expect(waiting).not.toBe(requested);
    expect(boardRowKey(waiting)).not.toBe(boardRowKey(requested));
  });
});

describe("boardSectionRows and boardSectionHeadings", () => {
  const sections: BoardSection[] = [
    {
      groupKey: "attention",
      groupTitle: "Attention",
      bucketKey: "requested-reviews",
      title: "Requested reviews",
      total: 130,
      prs: [first, second],
    },
    {
      groupKey: "extra",
      groupTitle: "",
      bucketKey: "tasks",
      title: "Tasks",
      total: 1,
      prs: [first],
      accent: "info",
    },
  ];

  it("flattens the rows in render order", () => {
    expect(boardSectionRows(sections)).toEqual([
      { pr: first, groupKey: "attention", bucketKey: "requested-reviews" },
      { pr: second, groupKey: "attention", bucketKey: "requested-reviews" },
      { pr: first, groupKey: "extra", bucketKey: "tasks" },
    ]);
  });

  it("keys each heading by its placement, with the rows read", () => {
    expect([...boardSectionHeadings(sections)]).toEqual([
      [
        "attention/requested-reviews",
        {
          groupTitle: "Attention",
          title: "Requested reviews",
          total: 130,
          loaded: 2,
        },
      ],
      [
        "extra/tasks",
        { groupTitle: "", title: "Tasks", total: 1, loaded: 1, accent: "info" },
      ],
    ]);
  });
});

describe("isSameBoardSectionHeading", () => {
  it("compares what the heading shows", () => {
    expect(isSameBoardSectionHeading(heading(), heading())).toBe(true);
    expect(isSameBoardSectionHeading(heading(), heading({ total: 3 }))).toBe(
      false,
    );
    expect(isSameBoardSectionHeading(heading(), heading({ loaded: 1 }))).toBe(
      false,
    );
    expect(
      isSameBoardSectionHeading(heading(), heading({ accent: "danger" })),
    ).toBe(false);
  });
});

describe("groupEntriesByPlacement", () => {
  it("orders placements by their first entry, entries as given", () => {
    const entries: HeldEntry<string>[] = [
      { key: "a", item: "a", placement: "monday", status: "live" },
      { key: "b", item: "b", placement: "tuesday", status: "live" },
      { key: "c", item: "c", placement: "monday", status: "gone" },
    ];

    expect(groupEntriesByPlacement(entries)).toEqual([
      { placement: "monday", entries: [entries[0], entries[2]] },
      { placement: "tuesday", entries: [entries[1]] },
    ]);
  });
});

describe("buildHeldBoardGroups", () => {
  const requested = boardRowOf(first, "attention", "requested-reviews");
  const ready = boardRowOf(second, "attention", "ready-to-merge");
  const draft = boardRowOf(second, "in-progress", "drafts");

  it("rebuilds groups and buckets in the order of the headings", () => {
    const entries = [entryOf(requested), entryOf(draft), entryOf(ready)];
    const headings = new Map([
      ["attention/requested-reviews", heading()],
      ["attention/ready-to-merge", heading({ title: "Ready to merge" })],
      [
        "in-progress/drafts",
        heading({ groupTitle: "In progress", title: "Drafts" }),
      ],
    ]);

    expect(buildHeldBoardGroups(entries, headings)).toEqual([
      {
        key: "attention",
        title: "Attention",
        sections: [
          {
            placement: "attention/requested-reviews",
            bucketKey: "requested-reviews",
            heading: heading(),
            entries: [entries[0]],
          },
          {
            placement: "attention/ready-to-merge",
            bucketKey: "ready-to-merge",
            heading: heading({ title: "Ready to merge" }),
            entries: [entries[2]],
          },
        ],
      },
      {
        key: "in-progress",
        title: "In progress",
        sections: [
          {
            placement: "in-progress/drafts",
            bucketKey: "drafts",
            heading: heading({ groupTitle: "In progress", title: "Drafts" }),
            entries: [entries[1]],
          },
        ],
      },
    ]);
  });

  it("keeps an emptied bucket in its place while its row fades out", () => {
    // what an apply leaves: the row that left stands before the next row that
    // stays, here after the row that arrived in the following bucket
    const changesRequested = boardRowOf(
      first,
      "attention",
      "changes-requested",
    );
    const entries = [
      entryOf(changesRequested, "added"),
      entryOf(ready, "leaving"),
    ];
    const headings = new Map([
      ["attention/ready-to-merge", heading({ title: "Ready to merge" })],
      ["attention/changes-requested", heading({ title: "Changes requested" })],
    ]);

    expect(
      buildHeldBoardGroups(entries, headings).flatMap((group) =>
        group.sections.map((section) => section.bucketKey),
      ),
    ).toEqual(["ready-to-merge", "changes-requested"]);
  });

  it("keeps a bucket that only holds ghosts under the heading given for it", () => {
    const lastSeen = heading({ total: 1, loaded: 1 });

    expect(
      buildHeldBoardGroups(
        [entryOf(requested, "gone")],
        new Map([["attention/requested-reviews", lastSeen]]),
      ),
    ).toMatchObject([{ key: "attention", sections: [{ heading: lastSeen }] }]);
  });

  it("titles a bucket with no heading by its key", () => {
    expect(buildHeldBoardGroups([entryOf(requested)], new Map())).toMatchObject(
      [
        {
          key: "attention",
          title: "",
          sections: [{ heading: { title: "requested-reviews" } }],
        },
      ],
    );
  });
});

describe("mergeBoardSectionHeadings", () => {
  const a = heading({ title: "A" });
  const b = heading({ title: "B" });
  const c = heading({ title: "C" });

  it("keeps a bucket no longer sent after the bucket it followed", () => {
    const lastSeen = new Map([
      ["a", a],
      ["b", b],
      ["c", c],
    ]);
    const incoming = new Map([
      ["a", a],
      ["c", c],
    ]);

    expect([...mergeBoardSectionHeadings(lastSeen, incoming)]).toEqual([
      ["a", a],
      ["b", b],
      ["c", c],
    ]);
  });

  it("keeps the first bucket first once it is no longer sent", () => {
    const lastSeen = new Map([
      ["a", a],
      ["b", b],
    ]);

    expect([
      ...mergeBoardSectionHeadings(lastSeen, new Map([["b", b]])).keys(),
    ]).toEqual(["a", "b"]);
  });

  it("takes the incoming order and headings over the last seen ones", () => {
    const lastSeen = new Map([
      ["a", a],
      ["b", b],
    ]);
    const renamed = heading({ title: "B, renamed" });
    const incoming = new Map([
      ["c", c],
      ["b", renamed],
      ["a", a],
    ]);

    expect([...mergeBoardSectionHeadings(lastSeen, incoming)]).toEqual([
      ["c", c],
      ["b", renamed],
      ["a", a],
    ]);
  });
});

describe("areSameBoardSectionHeadings", () => {
  const a = heading({ title: "A" });
  const b = heading({ title: "B" });

  it("compares the headings and their order", () => {
    const headings = new Map([
      ["a", a],
      ["b", b],
    ]);

    expect(
      areSameBoardSectionHeadings(
        headings,
        new Map([
          ["a", { ...a }],
          ["b", { ...b }],
        ]),
      ),
    ).toBe(true);
    expect(
      areSameBoardSectionHeadings(
        headings,
        new Map([
          ["b", b],
          ["a", a],
        ]),
      ),
    ).toBe(false);
    expect(areSameBoardSectionHeadings(headings, new Map([["a", a]]))).toBe(
      false,
    );
    expect(
      areSameBoardSectionHeadings(
        headings,
        new Map([
          ["a", a],
          ["b", heading({ title: "B", total: 9 })],
        ]),
      ),
    ).toBe(false);
  });
});
