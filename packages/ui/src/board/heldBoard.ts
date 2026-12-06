import type { ReviewflowBoardPr } from "@reviewflow/sdk";
import type { Accent, HeldEntry, SVGIconElement } from "alouette";
import type { BoardRowInfo } from "./pull-request-row.tsx";

/** The `groupKey` {@link BoardRowInfo} reports for the rows of an extra section. */
export const extraSectionGroupKey = "extra";

/** The `groupKey` {@link BoardRowInfo} reports for the rows of the closed view. */
export const closedSectionGroupKey = "closed";

export const boardRowPlacement = ({
  groupKey,
  bucketKey,
}: Pick<BoardRowInfo, "bucketKey" | "groupKey">): string =>
  `${groupKey}/${bucketKey}`;

/**
 * A pull request sits in every bucket whose criteria it meets (changes
 * requested by one reviewer while another is still asked, say), so its id
 * alone does not name a row. With the bucket in the key, a pull request
 * changing bucket is one row leaving and another arriving.
 */
export const boardRowKey = (row: BoardRowInfo): string =>
  `${boardRowPlacement(row)}/${row.pr.id}`;

const rowsByPr = new WeakMap<ReviewflowBoardPr, Map<string, BoardRowInfo>>();

/**
 * The row of a pull request in one bucket, the same object for as long as the
 * pull request object is: `useHeldList` applies again, in the same render,
 * whenever one of its items changes identity, so rows built anew by the
 * component that calls it never settle.
 */
export const boardRowOf = (
  pr: ReviewflowBoardPr,
  groupKey: string,
  bucketKey: string,
): BoardRowInfo => {
  const placement = boardRowPlacement({ groupKey, bucketKey });
  const rows = rowsByPr.get(pr) ?? new Map<string, BoardRowInfo>();
  rowsByPr.set(pr, rows);
  const row = rows.get(placement) ?? { pr, groupKey, bucketKey };
  rows.set(placement, row);
  return row;
};

/** What a bucket shows around its rows. */
export interface BoardSectionHeading {
  /** empty when the bucket's group has no heading: an extra section, the closed view */
  groupTitle: string;
  title: string;
  /** the bucket's size in reviewflow */
  total: number;
  /** the rows read from it that pass the filters; fewer than `total` when the pages read stop short */
  loaded: number;
  /** Replaces the glyph looked up from a reviewflow bucket key: an app's own section has none. */
  icon?: SVGIconElement;
  /** Replaces the accent looked up from a reviewflow bucket key. */
  accent?: Accent;
}

/** One bucket as the data source sends it, filters applied. */
export interface BoardSection extends Omit<BoardSectionHeading, "loaded"> {
  groupKey: string;
  bucketKey: string;
  prs: readonly ReviewflowBoardPr[];
}

export const boardSectionRows = (
  sections: readonly BoardSection[],
): BoardRowInfo[] =>
  sections.flatMap(({ prs, groupKey, bucketKey }) =>
    prs.map((pr) => boardRowOf(pr, groupKey, bucketKey)),
  );

export const boardSectionHeadings = (
  sections: readonly BoardSection[],
): Map<string, BoardSectionHeading> =>
  new Map(
    sections.map(({ prs, groupKey, bucketKey, ...heading }) => [
      boardRowPlacement({ groupKey, bucketKey }),
      { ...heading, loaded: prs.length },
    ]),
  );

/**
 * `icon` is left out: an app may build its element on every render, and a
 * heading compared by it would never be the one last seen.
 */
export const isSameBoardSectionHeading = (
  a: BoardSectionHeading,
  b: BoardSectionHeading,
): boolean =>
  a.groupTitle === b.groupTitle &&
  a.title === b.title &&
  a.total === b.total &&
  a.loaded === b.loaded &&
  a.accent === b.accent;

export type BoardSectionHeadings = ReadonlyMap<string, BoardSectionHeading>;

/**
 * The incoming headings in their order, with the last one seen of each bucket
 * the data source no longer sends kept right after the bucket it followed: a
 * bucket emptied while the board is held keeps its heading, and its place,
 * over its ghosts.
 */
export const mergeBoardSectionHeadings = (
  lastSeen: BoardSectionHeadings,
  incoming: BoardSectionHeadings,
): Map<string, BoardSectionHeading> => {
  const placements = [...incoming.keys()];
  const lastSeenPlacements = [...lastSeen.keys()];
  lastSeenPlacements.forEach((placement, index) => {
    if (incoming.has(placement)) return;
    const previous = lastSeenPlacements[index - 1];
    const position =
      previous === undefined ? 0 : placements.indexOf(previous) + 1;
    placements.splice(position, 0, placement);
  });
  const headings = new Map<string, BoardSectionHeading>();
  for (const placement of placements) {
    const heading = incoming.get(placement) ?? lastSeen.get(placement);
    if (heading !== undefined) headings.set(placement, heading);
  }
  return headings;
};

export const areSameBoardSectionHeadings = (
  a: BoardSectionHeadings,
  b: BoardSectionHeadings,
): boolean => {
  const placements = [...b.keys()];
  return (
    a.size === b.size &&
    [...a].every(([placement, heading], index) => {
      const other = b.get(placement);
      return (
        placements[index] === placement &&
        other !== undefined &&
        isSameBoardSectionHeading(heading, other)
      );
    })
  );
};

type NonEmptyArray<T> = [T, ...T[]];

export interface PlacementEntries<T> {
  placement: string;
  entries: NonEmptyArray<HeldEntry<T>>;
}

/** Placements in the order their first entry appears, entries in their order within each. */
export const groupEntriesByPlacement = <T>(
  entries: readonly HeldEntry<T>[],
): PlacementEntries<T>[] => {
  const byPlacement = new Map<string, NonEmptyArray<HeldEntry<T>>>();
  for (const entry of entries) {
    const placement = entry.placement ?? "";
    const ofPlacement = byPlacement.get(placement);
    if (ofPlacement === undefined) byPlacement.set(placement, [entry]);
    else ofPlacement.push(entry);
  }
  return [...byPlacement].map(([placement, ofPlacement]) => ({
    placement,
    entries: ofPlacement,
  }));
};

export interface HeldBoardSection {
  placement: string;
  bucketKey: string;
  heading: BoardSectionHeading;
  entries: HeldEntry<BoardRowInfo>[];
}

export interface HeldBoardGroup {
  key: string;
  title: string;
  sections: HeldBoardSection[];
}

/**
 * The groups and buckets the held rows are shown under, in the order of
 * `headings`, a bucket emptied upstream included for as long as it shows a
 * row. Not in the order its first row appears: a row fading out after an apply
 * stands before the next row that stays, which can belong to a later bucket.
 */
export const buildHeldBoardGroups = (
  entries: readonly HeldEntry<BoardRowInfo>[],
  headings: BoardSectionHeadings,
): HeldBoardGroup[] => {
  const ranks = new Map(
    [...headings.keys()].map((placement, rank) => [placement, rank]),
  );
  const rankOf = ({ placement }: PlacementEntries<BoardRowInfo>): number =>
    ranks.get(placement) ?? ranks.size;
  const groups = new Map<string, HeldBoardGroup>();
  for (const { placement, entries: ofSection } of groupEntriesByPlacement(
    entries,
  ).toSorted((a, b) => rankOf(a) - rankOf(b))) {
    // the row's key carries its placement, so its item never names another one
    const { groupKey, bucketKey } = ofSection[0].item;
    const heading = headings.get(placement) ?? {
      groupTitle: "",
      title: bucketKey,
      total: ofSection.length,
      loaded: ofSection.length,
    };
    const section = { placement, bucketKey, heading, entries: ofSection };
    const group = groups.get(groupKey);
    if (group === undefined) {
      groups.set(groupKey, {
        key: groupKey,
        title: heading.groupTitle,
        sections: [section],
      });
    } else {
      group.sections.push(section);
    }
  }
  return [...groups.values()];
};
