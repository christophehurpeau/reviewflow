import { diffPaths } from "@reviewflow/sdk";
import type { PullRequestCollapse } from "./pull-request-diff-collapse.ts";

/**
 * Viewed marks of a file whose hunks are split between the steps of a
 * walkthrough. GitHub marks a whole file, so ticking it in one step would call
 * read the hunks the other steps show: a part is marked here first, and the
 * file on GitHub once each of its parts is. GitHub's mark, once set, holds for
 * every part.
 */

/** The sections whose part is marked, by path; what GitHub does not know yet. */
export type ViewedPartMarks = ReadonlyMap<string, ReadonlySet<string>>;

export const noViewedPartMarks: ViewedPartMarks = new Map();

/** Where a split file stands, seen from one of its parts. */
export interface ViewedPart {
  /** this part is marked, by itself or with the whole file */
  viewed: boolean;
  viewedCount: number;
  total: number;
}

/** The keys of the sections showing each file: several for a split one. */
export const sectionsByPath = (
  sections: readonly { key: string; patch: string }[],
): ReadonlyMap<string, readonly string[]> => {
  const byPath = new Map<string, string[]>();
  for (const { key, patch } of sections) {
    for (const path of diffPaths(patch)) {
      const keys = byPath.get(path);
      if (keys === undefined) byPath.set(path, [key]);
      else keys.push(key);
    }
  }
  return byPath;
};

interface PartOfFile {
  marks: ViewedPartMarks;
  path: string;
  /** the section holding the part */
  section: string;
  /** every section holding one, this one included */
  holders: readonly string[];
}

/** null for a file shown whole, which has GitHub's mark only. */
export const viewedPartOf = ({
  marks,
  path,
  section,
  holders,
  fileViewed,
}: PartOfFile & { fileViewed: boolean }): ViewedPart | null => {
  if (holders.length < 2) return null;
  const marked = marks.get(path);
  const isMarked = (key: string): boolean =>
    fileViewed || marked?.has(key) === true;
  return {
    viewed: isMarked(section),
    viewedCount: holders.filter(isMarked).length,
    total: holders.length,
  };
};

export const withoutPartMarks = (
  marks: ViewedPartMarks,
  path: string,
): ViewedPartMarks => {
  if (!marks.has(path)) return marks;
  const rest = new Map(marks);
  rest.delete(path);
  return rest;
};

/**
 * What a press on a part's Viewed box changes: the marks held here, and the
 * file's own on GitHub, null when it stays as it is.
 *
 * The last part is not marked here: GitHub's mark shows it, so a request that
 * fails leaves it to tick again.
 */
export const pressViewedPart = ({
  marks,
  path,
  section,
  holders,
  fileViewed,
  viewed,
}: PartOfFile & { fileViewed: boolean; viewed: boolean }): {
  marks: ViewedPartMarks;
  file: boolean | null;
} => {
  if (holders.length < 2) {
    return { marks: withoutPartMarks(marks, path), file: viewed };
  }
  const marked = marks.get(path) ?? new Set<string>();
  const others = holders.filter((key) => key !== section);
  if (viewed) {
    if (others.every((key) => marked.has(key))) return { marks, file: true };
    return {
      marks: new Map(marks).set(path, new Set([...marked, section])),
      file: null,
    };
  }
  if (!fileViewed && marked.has(section)) {
    const rest = new Set(marked);
    rest.delete(section);
    return { marks: new Map(marks).set(path, rest), file: null };
  }
  // the file's mark covers this part, or is on its way when the part has none
  // of its own: it is taken off, and the other parts stay viewed
  return { marks: new Map(marks).set(path, new Set(others)), file: false };
};

/** A section's own open and closed files: closing one part leaves the others open. */
export const collapseOfSection = (
  collapse: PullRequestCollapse,
  section: string,
): PullRequestCollapse => {
  const keyOf = (fileKey: string): string => `${section}\n${fileKey}`;
  return {
    ...collapse,
    isCollapsed: (fileKey, byDefault) =>
      collapse.isCollapsed(keyOf(fileKey), byDefault),
    set: (fileKey, collapsed) => {
      collapse.set(keyOf(fileKey), collapsed);
    },
  };
};
