import { describe, expect, it, vi } from "vitest";
import type { ViewedPartMarks } from "./pull-request-viewed-parts.ts";
import {
  collapseOfSection,
  noViewedPartMarks,
  pressViewedPart,
  sectionsByPath,
  viewedPartOf,
} from "./pull-request-viewed-parts.ts";

const block = (path: string, line: number): string =>
  `diff --git a/${path} b/${path}
--- a/${path}
+++ b/${path}
@@ -${String(line)} +${String(line)} @@
-before
+after
`;

const holders = ["s1", "s2", "outside"];
const marksOf = (...sections: string[]): ViewedPartMarks =>
  new Map([["a.ts", new Set(sections)]]);

const press = (
  marks: ViewedPartMarks,
  section: string,
  viewed: boolean,
  fileViewed = false,
): ReturnType<typeof pressViewedPart> =>
  pressViewedPart({
    marks,
    path: "a.ts",
    section,
    holders,
    fileViewed,
    viewed,
  });

describe("sectionsByPath", () => {
  it("lists every section showing a part of a file", () => {
    expect(
      sectionsByPath([
        { key: "s1", patch: block("a.ts", 1) + block("b.ts", 1) },
        { key: "s2", patch: block("a.ts", 40) },
        { key: "s3", patch: "" },
      ]),
    ).toEqual(
      new Map([
        ["a.ts", ["s1", "s2"]],
        ["b.ts", ["s1"]],
      ]),
    );
  });
});

describe("viewedPartOf", () => {
  const partOf = (
    section: string,
    fileViewed: boolean,
  ): ReturnType<typeof viewedPartOf> =>
    viewedPartOf({
      marks: marksOf("s1"),
      path: "a.ts",
      section,
      holders,
      fileViewed,
    });

  it("counts the marked parts and tells this one's mark", () => {
    expect(partOf("s1", false)).toEqual({
      viewed: true,
      viewedCount: 1,
      total: 3,
    });
    expect(partOf("s2", false)).toEqual({
      viewed: false,
      viewedCount: 1,
      total: 3,
    });
  });

  it("takes GitHub's mark for every part", () => {
    expect(partOf("s2", true)).toEqual({
      viewed: true,
      viewedCount: 3,
      total: 3,
    });
  });

  it("has nothing to say of a file shown whole", () => {
    expect(
      viewedPartOf({
        marks: noViewedPartMarks,
        path: "a.ts",
        section: "s1",
        holders: ["s1"],
        fileViewed: true,
      }),
    ).toBeNull();
  });
});

describe("pressViewedPart", () => {
  it("marks one part without marking the file on GitHub", () => {
    expect(press(noViewedPartMarks, "s1", true)).toEqual({
      marks: marksOf("s1"),
      file: null,
    });
  });

  it("marks the file on GitHub with its last part, which waits for GitHub's mark", () => {
    expect(press(marksOf("s1", "outside"), "s2", true)).toEqual({
      marks: marksOf("s1", "outside"),
      file: true,
    });
  });

  it("takes one part's mark off", () => {
    expect(press(marksOf("s1", "s2"), "s1", false)).toEqual({
      marks: marksOf("s2"),
      file: null,
    });
  });

  it("takes GitHub's mark off with a part it covered, the other parts staying viewed", () => {
    expect(press(noViewedPartMarks, "s2", false, true)).toEqual({
      marks: marksOf("s1", "outside"),
      file: false,
    });
    expect(press(marksOf("s1", "outside"), "s1", false, true)).toEqual({
      marks: marksOf("s2", "outside"),
      file: false,
    });
  });

  it("goes straight to GitHub for a file shown whole", () => {
    expect(
      pressViewedPart({
        marks: noViewedPartMarks,
        path: "a.ts",
        section: "s1",
        holders: ["s1"],
        fileViewed: false,
        viewed: true,
      }),
    ).toEqual({ marks: noViewedPartMarks, file: true });
  });
});

describe("collapseOfSection", () => {
  it("keeps a file closed in one section open in another", () => {
    const closed = new Map<string, boolean>();
    const collapse = {
      isCollapsed: (key: string, byDefault: boolean) =>
        closed.get(key) ?? byDefault,
      set: (key: string, collapsed: boolean) => {
        closed.set(key, collapsed);
      },
      expandAll: vi.fn(),
      collapseAll: vi.fn(),
    };
    collapseOfSection(collapse, "s1").set("a.ts", true);
    expect(collapseOfSection(collapse, "s1").isCollapsed("a.ts", false)).toBe(
      true,
    );
    expect(collapseOfSection(collapse, "s2").isCollapsed("a.ts", false)).toBe(
      false,
    );
  });
});
