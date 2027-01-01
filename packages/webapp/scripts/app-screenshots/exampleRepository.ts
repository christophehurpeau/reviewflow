import type {
  CheckoutBranch,
  CheckoutBranchesResponse,
  CheckoutWorktree,
  CheckoutWorktreeStatus,
  OpenPullRequest,
} from "@reviewflow/sdk";

const ownerRepo = "reviewflow/storefront";
const home = "/Users/grace/dev/storefront";

const branch = (
  name: string,
  overrides: Partial<CheckoutBranch> = {},
): CheckoutBranch => ({
  name,
  sha: name,
  upstream: `origin/${name}`,
  ahead: 0,
  behind: 0,
  upstreamGone: false,
  merged: false,
  worktreePath: null,
  lastCommit: { subject: name, committedAt: "2026-11-06T08:30:00.000Z" },
  ...overrides,
});

const worktree = (name: string, directory: string): CheckoutWorktree => ({
  path: directory === "" ? home : `${home}/.claude/worktrees/${directory}`,
  main: directory === "",
  branch: name,
  headSha: name,
  lock: null,
  prunable: false,
});

const status = (
  { path, branch: name }: CheckoutWorktree,
  overrides: Partial<NonNullable<CheckoutWorktreeStatus["status"]>> = {},
): CheckoutWorktreeStatus => ({
  path,
  status: {
    path,
    branch: name,
    commit: null,
    upstream: name === null ? null : `origin/${name}`,
    ahead: 0,
    behind: 0,
    modified: 0,
    untracked: 0,
    ...overrides,
  },
});

const pullRequest = (
  described: Pick<
    OpenPullRequest,
    "author" | "headRefName" | "number" | "title"
  >,
): OpenPullRequest => ({
  ...described,
  isDraft: false,
  headOwnerRepo: ownerRepo,
  authorAvatarUrl: null,
  updatedAt: "2026-11-06T08:30:00.000Z",
});

const main = worktree("main", "");
const priceFormat = worktree("feat/price-format", "feat-price-format");
const cartTotals = worktree("ada/cart-totals-cache", "ada-cart-totals-cache");

const branches: CheckoutBranchesResponse = {
  base: { name: "main", ref: "origin/main", sha: "main" },
  worktrees: [main, priceFormat, cartTotals],
  branches: [
    branch("main", { worktreePath: main.path }),
    branch("feat/price-format", { worktreePath: priceFormat.path }),
    branch("ada/cart-totals-cache", { worktreePath: cartTotals.path }),
    branch("feat/gift-cards", { ahead: 2 }),
    branch("fix/discount-rounding", { upstreamGone: true }),
    branch("chore/drop-old-routes", { merged: true }),
  ],
};

const noError = { error: null, loading: false };

/** What the repository's screenshot shows, as the args of the story of the app's sidebar. */
export const repositoryArgs = {
  ownerRepo,
  branches: { value: branches, ...noError },
  worktreeStatuses: [
    status(main, { behind: 3 }),
    status(priceFormat, { modified: 2, untracked: 1 }),
    status(cartTotals),
  ],
  pulls: {
    value: {
      totalCount: 3,
      pullRequests: [
        pullRequest({
          number: 482,
          title: "Cache the cart totals per session",
          headRefName: "ada/cart-totals-cache",
          author: "ada",
        }),
        pullRequest({
          number: 503,
          title: "Move the price formatting to the server",
          headRefName: "feat/price-format",
          author: "grace",
        }),
        pullRequest({
          number: 490,
          title: "Drop the legacy checkout route",
          headRefName: "linus/legacy-checkout",
          author: "linus",
        }),
      ],
    },
    ...noError,
  },
  selection: { kind: "worktree", path: cartTotals.path },
  selectedPullRequest: null,
};
