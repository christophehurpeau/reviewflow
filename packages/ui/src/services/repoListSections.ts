import type { CheckoutRepo, CheckoutStatus } from "@reviewflow/sdk";

/** A checkout and what git says of it. */
export interface RepoListItem {
  repo: CheckoutRepo;
  /** undefined while it is read; null when git could not read it */
  status: CheckoutStatus | null | undefined;
}

export type RepoListSectionKey = "inProgress" | "others" | "unusable";

/** Something here exists nowhere else: uncommitted, not pushed, or never published. */
const holdsLocalWork = (status: CheckoutStatus): boolean =>
  status.modified + status.untracked > 0 ||
  (status.ahead ?? 0) > 0 ||
  (status.branch !== null && status.upstream === null);

export const repoListSectionOf = ({
  repo,
  status,
}: RepoListItem): RepoListSectionKey => {
  if (repo.problem !== null) return "unusable";
  return status !== null && status !== undefined && holdsLocalWork(status)
    ? "inProgress"
    : "others";
};

const lastCommitTime = ({ status }: RepoListItem): number =>
  status?.commit ? Date.parse(status.commit.committedAt) : 0;

/** Last commit first, so the repositories left alone for months sink; then by name. */
export const sortRepoListItems = (items: RepoListItem[]): RepoListItem[] =>
  items.toSorted(
    (left, right) =>
      lastCommitTime(right) - lastCommitTime(left) ||
      left.repo.ownerRepo.localeCompare(right.repo.ownerRepo),
  );

/** On the repository's name or the branch it has out, case aside. */
export const matchesRepoSearch = (
  { ownerRepo, branch }: Pick<CheckoutRepo, "branch" | "ownerRepo">,
  search: string,
): boolean => {
  const wanted = search.trim().toLowerCase();
  return (
    ownerRepo.toLowerCase().includes(wanted) ||
    (branch ?? "").toLowerCase().includes(wanted)
  );
};
