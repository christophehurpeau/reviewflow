import type { PullRequestRef } from "@reviewflow/sdk";

const isSameRef = (a: PullRequestRef, b: PullRequestRef): boolean =>
  a.number === b.number &&
  a.ownerRepo.toLowerCase() === b.ownerRepo.toLowerCase();

export const areSameRefLists = (
  a: readonly PullRequestRef[],
  b: readonly PullRequestRef[],
): boolean =>
  a.length === b.length && a.every((ref, index) => isSameRef(ref, b[index]!));

/**
 * The live list, with the pull requests it lost since the trail was seen put
 * back where they stood: a pull request leaving the list once reviewed stays
 * between its neighbours, so previous and next still reach them.
 */
export const mergeListTrail = (
  trail: readonly PullRequestRef[],
  live: readonly PullRequestRef[],
): readonly PullRequestRef[] => {
  const merged = [...live];
  let insertAt = 0;
  for (const ref of trail) {
    const index = merged.findIndex((candidate) => isSameRef(candidate, ref));
    if (index === -1) {
      merged.splice(insertAt, 0, ref);
      insertAt += 1;
    } else {
      insertAt = index + 1;
    }
  }
  return merged;
};

export interface ListNeighbors {
  previous: PullRequestRef | null;
  next: PullRequestRef | null;
  /** 1-based; null when the current pull request is not in the list */
  position: number | null;
}

/** Out of the list (left it before it was ever seen there): next is its first pull request. */
export const listNeighbors = (
  list: readonly PullRequestRef[],
  current: PullRequestRef,
): ListNeighbors => {
  const index = list.findIndex((ref) => isSameRef(ref, current));
  if (index === -1) {
    return { previous: null, next: list[0] ?? null, position: null };
  }
  return {
    previous: list[index - 1] ?? null,
    next: list[index + 1] ?? null,
    position: index + 1,
  };
};
