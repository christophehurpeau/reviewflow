/**
 * The JSON routes behind the app's data source: the same paths, query
 * parameters, bodies and answers as a pull request screen expects, minus any
 * cache (every read goes to GitHub). A handler takes the request as plain data
 * and answers `{ status, body }`, so the routes are exercised without binding
 * a port; `server.ts` only moves bytes.
 */
import type {
  BranchCleanupRequest,
  BranchCleanupResultsResponse,
  BranchDiffScope,
  BranchPullRequest,
  BranchPullRequestCandidate,
  BranchPullRequestsResponse,
  BranchRestoreRequest,
  CheckoutBranchDiffResponse,
  CheckoutBranchesResponse,
  CheckoutCommitsResponse,
  CheckoutFileAtHead,
  CheckoutFileRead,
  CheckoutFileSaveRequest,
  CheckoutFileSaveResponse,
  CheckoutFilesResponse,
  CheckoutRepo,
  CheckoutReposResponse,
  CheckoutSyncResponse,
  CheckoutWorktree,
  CheckoutWorktreeStatusesResponse,
  CloneRepositoryRequest,
  CloneRepositoryResponse,
  CommitDiffResponse,
  CommitFilesRequest,
  CommitFilesResponse,
  CommittedFile,
  DiffImpactsResponse,
  DiffReadingOrderResponse,
  DiffStep,
  DiffWhitespace,
  EditPullRequestOptions,
  EditPullRequestRequest,
  EditPullRequestResponse,
  GitHubTransport,
  OpenPullRequestsResponse,
  PullRequestCandidatesResponse,
  PullRequestDiffResponse,
  PullRequestFileContentsResponse,
  PullRequestHead,
  PullRequestPart,
  PullRequestPartResponse,
  PullRequestRef,
  PullRequestRevisionsResponse,
  RepoPathSuggestionsResponse,
  ToolsStatusResponse,
  WorktreeCreationRequest,
  WorktreeCreationResult,
  WorktreeRemovalRequest,
  WorktreeRemovalResult,
  WorktreeRemovalStatus,
  WorktreeRemovalStatusResponse,
} from "@reviewflow/sdk";
import {
  isBranchDiffScope,
  isDiffWhitespace,
  isPullRequestPart,
  pullRequestOfWorktreePath,
  pullRequestRefOf,
} from "@reviewflow/sdk";
import type { CheckoutRoots } from "@reviewflow/sdk/files";
import { readEditableFile, saveEditableFile } from "@reviewflow/sdk/files";
import type {
  RepoChange,
  WorktreeRemovalPlan,
  WorktreeSource,
} from "@reviewflow/sdk/git";
import {
  cleanUpBranches,
  readBranchCleanup,
  readSettledPullRequests,
  restoreBranches,
} from "./branchCleanup.ts";
import type { ClonePlan } from "./clone.ts";
import { planClone } from "./clone.ts";
import {
  checkCheckout,
  describeRepoAttachment,
  readConfig,
  resolveCheckout,
  validateConfigSource,
} from "./config.ts";
import { credentialsUnreadableCode } from "./credentials/store.ts";
import {
  countLinkedWorktrees,
  listCheckouts,
  resolveListedCheckout,
  suggestRepoPaths,
} from "./discovery.ts";
import { errorMessage } from "./errorMessage.ts";
import { formatEvent, heartbeatFrame, heartbeatMs } from "./eventStream.ts";
import type {
  ReviewflowService,
  SetReviewflowTokenRequest,
} from "./reviewflowService.ts";
import { tokenRefusedCode } from "./reviewflowService.ts";

export const apiRoutes = {
  configFile: "/api/config/file",
  configRepo: "/api/config/repo",
  configRepoPathSuggestions: "/api/config/repo-paths/suggestions",
  repos: "/api/repos",
  repoClone: "/api/repos/clone",
  repoDiff: "/api/repos/diff",
  repoCommits: "/api/repos/commits",
  repoCommit: "/api/repos/commit",
  repoStatus: "/api/repos/status",
  repoPull: "/api/repos/pull",
  repoPush: "/api/repos/push",
  repoBranches: "/api/repos/branches",
  repoPulls: "/api/repos/pulls",
  repoBranchPulls: "/api/repos/branch-pulls",
  repoSettledPulls: "/api/repos/settled-pulls",
  repoWorktreeStatuses: "/api/repos/worktree-statuses",
  repoWatch: "/api/repos/watch",
  repoWorktreeStatus: "/api/repos/worktree-status",
  repoWorktreeRemove: "/api/repos/worktree-remove",
  repoWorktreeCreate: "/api/repos/worktree-create",
  repoCommitFiles: "/api/repos/commit-files",
  repoBranchCleanup: "/api/repos/branch-cleanup",
  repoBranchRestore: "/api/repos/branch-restore",
  repoFiles: "/api/repos/files",
  repoFile: "/api/repos/file",
  prDetail: "/api/prs/detail",
  prCandidates: "/api/prs/candidates",
  prRevisions: "/api/prs/revisions",
  prEdit: "/api/prs/edit",
  prDiff: "/api/prs/diff",
  prFile: "/api/prs/file",
  prReadingOrder: "/api/prs/reading-order",
  prImpacts: "/api/prs/impacts",
  reviewflowStatus: "/api/reviewflow/status",
  reviewflowToken: "/api/reviewflow/token",
  reviewflowBoard: "/api/reviewflow/board",
  reviewflowClosed: "/api/reviewflow/closed",
  reviewflowPr: "/api/reviewflow/pr",
  events: "/api/events",
  toolsStatus: "/api/tools/status",
} as const;

/** What the routes call; wired to `@reviewflow/sdk` in `operations.ts`. */
export interface PullRequestOperations {
  fetchPullRequestPart: <Part extends PullRequestPart>(
    transport: GitHubTransport,
    ref: PullRequestRef,
    part: Part,
  ) => Promise<PullRequestPartResponse<Part>>;
  fetchPullRequestCandidates: (
    transport: GitHubTransport,
    ref: PullRequestRef,
  ) => Promise<PullRequestCandidatesResponse>;
  fetchPullRequestRevisions: (
    transport: GitHubTransport,
    subjectId: string,
  ) => Promise<PullRequestRevisionsResponse>;
  parsePullRequestEdit: (
    value: unknown,
  ) => EditPullRequestRequest["edit"] | string;
  editPullRequest: (
    transport: GitHubTransport,
    request: EditPullRequestRequest,
    options: Pick<EditPullRequestOptions, "onReviewSubmitted">,
  ) => Promise<string | null>;
  readPullRequestDiff: (params: {
    checkout: string;
    transport: GitHubTransport;
    ref: PullRequestRef;
    head: string;
    base: string;
    whitespace: DiffWhitespace;
    onStep?: (step: DiffStep) => void;
  }) => Promise<PullRequestDiffResponse>;
  readFileAtSha: (
    checkout: string,
    sha: string,
    path: string,
  ) => Promise<string>;
  readReadingOrder: (params: {
    checkout: string;
    head: string;
    base: string;
    signal?: AbortSignal;
  }) => Promise<DiffReadingOrderResponse>;
  readImpacts: (params: {
    checkout: string;
    head: string;
    base: string;
    signal?: AbortSignal;
  }) => Promise<DiffImpactsResponse>;
  readHeadBranch: (checkout: string) => Promise<string | null>;
  readCheckoutBranchDiff: (params: {
    checkout: string;
    scope: BranchDiffScope;
    whitespace: DiffWhitespace;
    /** a local branch in place of the checkout's HEAD */
    branch?: string;
  }) => Promise<CheckoutBranchDiffResponse>;
  readRecentCommits: (params: {
    checkout: string;
    limit: number;
    /** a local branch in place of the checkout's HEAD */
    branch?: string;
  }) => Promise<CheckoutCommitsResponse>;
  readCommitDiff: (params: {
    checkout: string;
    sha: string;
    whitespace: DiffWhitespace;
  }) => Promise<CommitDiffResponse>;
  readCheckoutSync: (params: {
    checkout: string;
    fetch: "always" | "never";
  }) => Promise<CheckoutSyncResponse>;
  pullCheckout: (checkout: string) => Promise<void>;
  pushCheckout: (checkout: string) => Promise<void>;
  listWorktrees: (checkout: string) => Promise<CheckoutWorktree[]>;
  readWorktreeStatuses: (
    checkout: string,
  ) => Promise<CheckoutWorktreeStatusesResponse>;
  readBranches: (checkout: string) => Promise<CheckoutBranchesResponse>;
  fetchOpenPullRequests: (
    transport: GitHubTransport,
    ownerRepo: string,
  ) => Promise<OpenPullRequestsResponse>;
  fetchBranchPullRequests: (
    transport: GitHubTransport,
    ownerRepo: string,
    branch: string,
  ) => Promise<BranchPullRequestCandidate[]>;
  linkBranchPullRequests: (params: {
    checkout: string;
    branch: string;
    pullRequests: BranchPullRequestCandidate[];
    tip?: string;
    defaultBranch?: string;
  }) => Promise<BranchPullRequest[]>;
  readWorktreeRemovalStatus: (params: {
    worktree: string;
    pullRequestHeads: { number: number; sha: string }[];
  }) => Promise<WorktreeRemovalStatus>;
  /** throws the first refusal; resolves with what `completeWorktreeRemoval` runs */
  prepareWorktreeRemoval: (params: {
    worktree: string;
    pullRequestHeads: { number: number; sha: string }[];
    deleteBranch: boolean;
  }) => Promise<WorktreeRemovalPlan>;
  completeWorktreeRemoval: (
    plan: WorktreeRemovalPlan,
  ) => Promise<WorktreeRemovalResult>;
  fetchPullRequestHead: (
    transport: GitHubTransport,
    ref: PullRequestRef,
  ) => Promise<PullRequestHead>;
  /** `cwd` is the main checkout */
  createWorktree: (params: {
    cwd: string;
    source: WorktreeSource;
  }) => Promise<WorktreeCreationResult>;
  commitFiles: (
    params: CommitFilesRequest & { cwd: string },
  ) => Promise<CommitFilesResponse>;
  countUnsavedCommits: (params: {
    cwd: string;
    sha: string;
    pullRequestHeads: { number: number; sha: string }[];
  }) => Promise<number>;
  deleteBranchAt: (branch: {
    cwd: string;
    name: string;
    sha: string;
  }) => Promise<void>;
  restoreBranchAt: (branch: {
    cwd: string;
    name: string;
    sha: string;
  }) => Promise<void>;
  listCheckoutFiles: (checkout: string) => Promise<CheckoutFilesResponse>;
  readCheckoutFile: (
    roots: CheckoutRoots,
    path: string,
  ) => CheckoutFileRead | { refused: string };
  readCheckoutFileAtHead: (
    checkout: string,
    path: string,
  ) => Promise<CheckoutFileAtHead | { refused: string }>;
  saveCheckoutFile: (
    roots: CheckoutRoots,
    request: CheckoutFileSaveRequest,
  ) => Promise<CheckoutFileSaveResponse | { refused: string }>;
  cloneRepository: (plan: ClonePlan) => Promise<void>;
  readToolsStatus: () => Promise<ToolsStatusResponse>;
  /** follows the repository's refs and `checkout`'s files; resolves with how it stops */
  watchCheckout: (params: {
    mainCheckout: string;
    checkout: string;
    onChange: (change: RepoChange) => void;
    onError: (error: unknown) => void;
  }) => Promise<() => void>;
}

export interface RouteDeps {
  transport: GitHubTransport;
  operations: PullRequestOperations;
  configPath: string;
  reviewflow: ReviewflowService;
  /** aborted when the server closes: stops the parsing of the reads in flight */
  closing?: AbortSignal;
}

export interface RouteRequest {
  method: string;
  pathname: string;
  query: URLSearchParams;
  /** reads the body on demand; only POST routes call it */
  readJson: () => Promise<unknown>;
  /** aborted when the client goes away before the answer */
  signal?: AbortSignal;
}

export interface RouteAnswer {
  status: number;
  body: unknown;
  /**
   * Set instead of `body` for a streamed answer: `application/x-ndjson`, one
   * json value per line, written as the iterable yields. Never throws: a
   * failure is its last line.
   */
  lines?: AsyncIterable<object>;
  /**
   * Set instead of `body` for `text/event-stream`: called once with the
   * connection's writer, returns how it is closed. The server writes the
   * headers and calls the closer when the socket does.
   */
  events?: (write: (chunk: string) => void) => () => void;
}

const ok = (body: unknown): RouteAnswer => ({ status: 200, body });
const bad = (error: string): RouteAnswer => ({ status: 400, body: { error } });
const notAllowed = (): RouteAnswer => ({
  status: 405,
  body: { error: "method not allowed" },
});

const isSha = (value: string): boolean => /^[\da-f]{40}$/i.test(value);

/** `?repo=&number=` of a GET. */
const readRef = (
  request: RouteRequest,
): RouteAnswer | { ref: PullRequestRef } => {
  const ref = pullRequestRefOf(
    request.query.get("repo"),
    Number(request.query.get("number") ?? ""),
  );
  return typeof ref === "string" ? bad(ref) : { ref };
};

const isAnswer = (value: object): value is RouteAnswer => "status" in value;

type Handler = (deps: RouteDeps, request: RouteRequest) => Promise<RouteAnswer>;

/** The config file as it is on disk now: what the editor opens on. */
const handleConfigFile: Handler = async ({ configPath }, request) => {
  if (request.method === "GET") {
    return ok({ path: configPath, ...readEditableFile(configPath) });
  }
  if (request.method !== "PUT") return notAllowed();
  const payload = (await request.readJson()) as {
    source?: unknown;
    expectedSource?: unknown;
  } | null;
  if (typeof payload?.source !== "string") {
    return bad("source must be a string");
  }
  if (typeof payload.expectedSource !== "string") {
    return bad("expectedSource must be the text the editor opened on");
  }
  const result = await saveEditableFile({
    path: configPath,
    source: payload.source,
    expectedSource: payload.expectedSource,
    validate: validateConfigSource,
  });
  if (result.status === "invalid") return bad(result.error);
  if (result.status === "conflict") {
    return { status: 409, body: { conflict: { source: result.source } } };
  }
  return ok({
    path: configPath,
    source: result.source,
    exists: true,
    warnings: result.warnings,
  });
};

/** Whether a repository has a checkout to read a diff from, before any diff is asked for. */
const handleConfigRepo: Handler = async ({ configPath }, request) => {
  if (request.method !== "GET") return notAllowed();
  const repo = request.query.get("repo") ?? "";
  if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) return bad("repo must be owner/repo");
  return ok(await describeRepoAttachment(configPath, repo));
};

/** The folders under the home directory that `repoPaths` could add: scanned on each call. */
const handleRepoPathSuggestions: Handler = async ({ configPath }, request) => {
  if (request.method !== "GET") return notAllowed();
  const { repoPaths } = readConfig(configPath);
  const body: RepoPathSuggestionsResponse = {
    suggestions: await suggestRepoPaths({ repoPaths }),
  };
  return ok(body);
};

const handleRepos: Handler = async ({ operations, configPath }, request) => {
  if (request.method !== "GET") return notAllowed();
  const listing = await listCheckouts(configPath, {
    refresh: request.query.get("refresh") === "1",
  });
  const body: CheckoutReposResponse = {
    configPath,
    repoPaths: listing.repoPaths,
    scannedAt: listing.scannedAt,
    repos: await Promise.all(
      listing.checkouts.map(async (checkout): Promise<CheckoutRepo> => {
        const problem = await checkCheckout(checkout.ownerRepo, checkout.path);
        const branch =
          problem === null
            ? await operations.readHeadBranch(checkout.path)
            : null;
        return {
          ...checkout,
          branch,
          linkedWorktrees: await countLinkedWorktrees(checkout.path),
          problem,
        };
      }),
    ),
  };
  return ok(body);
};

/** git's failure (a missing base, an unknown commit) is the answer, as a 400. */
const gitAnswer = async (
  read: () => Promise<unknown>,
): Promise<RouteAnswer> => {
  try {
    return ok(await read());
  } catch (error) {
    return bad(errorMessage(error));
  }
};

/** A second press while the first clone runs would race it into the same directory. */
const cloningTargets = new Set<string>();

/**
 * Clones into one of `repoPaths` (`planClone`), then scans the folders again
 * so the listing and every route reading a listed checkout see it. Answered
 * once the clone is done; it goes on if the client leaves.
 */
const handleRepoClone: Handler = async (
  { operations, configPath },
  request,
) => {
  if (request.method !== "POST") return notAllowed();
  const payload =
    (await request.readJson()) as Partial<CloneRepositoryRequest> | null;
  const plan = planClone({
    repoPaths: readConfig(configPath).repoPaths,
    ownerRepo: payload?.ownerRepo,
    folder: payload?.folder,
  });
  if ("refused" in plan) return bad(plan.refused);
  if (cloningTargets.has(plan.target)) {
    return bad(`${plan.ownerRepo} is already being cloned into ${plan.target}`);
  }
  cloningTargets.add(plan.target);
  try {
    return await gitAnswer(async (): Promise<CloneRepositoryResponse> => {
      await operations.cloneRepository(plan);
      await listCheckouts(configPath, { refresh: true });
      return { ownerRepo: plan.ownerRepo, path: plan.target };
    });
  } finally {
    cloningTargets.delete(plan.target);
  }
};

const ownerRepoPattern = /^[^/\s]+\/[^/\s]+$/;

/**
 * The listed checkout the request names (`resolveListedCheckout`), or the
 * refusal to answer with. With `worktree`, one of its worktrees instead: only
 * a path `git worktree list` names, never any path from the request.
 */
const readListedCheckoutRoots = async (
  { operations, configPath }: Pick<RouteDeps, "configPath" | "operations">,
  request: RouteRequest,
): Promise<Required<CheckoutRoots> | RouteAnswer> => {
  const repo = request.query.get("repo") ?? "";
  if (!ownerRepoPattern.test(repo)) return bad("repo must be owner/repo");
  const resolved = await resolveListedCheckout(configPath, repo);
  if ("refused" in resolved) return bad(resolved.refused);
  const mainCheckout = resolved.checkout;
  const worktree = request.query.get("worktree");
  if (worktree === null || worktree === mainCheckout) {
    return { checkout: mainCheckout, mainCheckout };
  }
  const worktrees = await operations
    .listWorktrees(mainCheckout)
    .catch(() => []);
  const known = worktrees.some(
    ({ path, prunable }) => path === worktree && !prunable,
  );
  return known
    ? { checkout: worktree, mainCheckout }
    : bad(`${worktree} is not a worktree of ${repo}`);
};

const readListedCheckout = async (
  deps: Pick<RouteDeps, "configPath" | "operations">,
  request: RouteRequest,
): Promise<string | RouteAnswer> => {
  const roots = await readListedCheckoutRoots(deps, request);
  return isAnswer(roots) ? roots : roots.checkout;
};

/** Every file of the checkout's working tree (`listCheckoutFiles`). */
const handleRepoFiles: Handler = async (
  { operations, configPath },
  request,
) => {
  if (request.method !== "GET") return notAllowed();
  const checkout = await readListedCheckout(
    { operations, configPath },
    request,
  );
  if (typeof checkout !== "string") return checkout;
  return gitAnswer(() => operations.listCheckoutFiles(checkout));
};

/**
 * One file of the checkout: GET reads it, PUT saves it. The path is confined
 * to the checkout (and its main checkout, for a worktree's symlinks) by
 * `resolveCheckoutPath`: a refusal is a 400, but a symlink leading to no file
 * of the repository is read as `{ status: "link" }`. A save's conflict is an answer,
 * not a failure — a 200 carrying `{ status: "conflict" }`, which the editor
 * offers to reload. `at=head` reads the file as `HEAD` has it instead
 * (`readCheckoutFileAtHead`), what the editor's draft is diffed against.
 */
const handleRepoFile: Handler = async ({ operations, configPath }, request) => {
  if (request.method !== "GET" && request.method !== "PUT") {
    return notAllowed();
  }
  const roots = await readListedCheckoutRoots(
    { operations, configPath },
    request,
  );
  if (isAnswer(roots)) return roots;
  if (request.method === "GET" && request.query.get("at") === "head") {
    const atHead = await operations.readCheckoutFileAtHead(
      roots.checkout,
      request.query.get("path") ?? "",
    );
    return "refused" in atHead ? bad(atHead.refused) : ok(atHead);
  }
  if (request.method === "GET") {
    const read = operations.readCheckoutFile(
      roots,
      request.query.get("path") ?? "",
    );
    return "refused" in read ? bad(read.refused) : ok(read);
  }
  const payload = (await request.readJson()) as Partial<
    Record<keyof CheckoutFileSaveRequest, unknown>
  > | null;
  if (typeof payload?.path !== "string") return bad("path must be a string");
  if (typeof payload.source !== "string") {
    return bad("source must be a string");
  }
  if (typeof payload.expectedSource !== "string") {
    return bad("expectedSource must be the text the editor opened on");
  }
  const saved = await operations.saveCheckoutFile(roots, {
    path: payload.path,
    source: payload.source,
    expectedSource: payload.expectedSource,
  });
  return "refused" in saved ? bad(saved.refused) : ok(saved);
};

const readWhitespace = (
  request: RouteRequest,
): DiffWhitespace | RouteAnswer => {
  const whitespace = request.query.get("whitespace") ?? "show";
  return isDiffWhitespace(whitespace)
    ? whitespace
    : bad("whitespace must be show or hide");
};

/**
 * `branch`: a local branch read in place of the checkout's HEAD, as `{}` when
 * absent so the read keeps its HEAD. git checks it exists as `refs/heads/…`.
 */
const readBranchParam = (
  request: RouteRequest,
): { branch?: string } | RouteAnswer => {
  const branch = request.query.get("branch");
  if (branch === null) return {};
  return branch.trim() === "" ? bad("branch must not be empty") : { branch };
};

const handleRepoDiff: Handler = async ({ operations, configPath }, request) => {
  if (request.method !== "GET") return notAllowed();
  const scope = request.query.get("scope") ?? "committed";
  if (!isBranchDiffScope(scope)) {
    return bad("scope must be committed or uncommitted");
  }
  const whitespace = readWhitespace(request);
  if (typeof whitespace !== "string") return whitespace;
  const branch = readBranchParam(request);
  if (isAnswer(branch)) return branch;
  const checkout = await readListedCheckout(
    { operations, configPath },
    request,
  );
  if (typeof checkout !== "string") return checkout;
  return gitAnswer(() =>
    operations.readCheckoutBranchDiff({
      checkout,
      scope,
      whitespace,
      ...branch,
    }),
  );
};

const maxRecentCommits = 100;

const handleRepoCommits: Handler = async (
  { operations, configPath },
  request,
) => {
  if (request.method !== "GET") return notAllowed();
  const limit = Number(request.query.get("limit") ?? "30");
  if (!Number.isInteger(limit) || limit < 1 || limit > maxRecentCommits) {
    return bad(`limit must be between 1 and ${String(maxRecentCommits)}`);
  }
  const branch = readBranchParam(request);
  if (isAnswer(branch)) return branch;
  const checkout = await readListedCheckout(
    { operations, configPath },
    request,
  );
  if (typeof checkout !== "string") return checkout;
  return gitAnswer(() =>
    operations.readRecentCommits({ checkout, limit, ...branch }),
  );
};

const handleRepoCommit: Handler = async (
  { operations, configPath },
  request,
) => {
  if (request.method !== "GET") return notAllowed();
  const sha = request.query.get("sha") ?? "";
  if (!isSha(sha)) return bad("sha must be a commit sha");
  const whitespace = readWhitespace(request);
  if (typeof whitespace !== "string") return whitespace;
  const checkout = await readListedCheckout(
    { operations, configPath },
    request,
  );
  if (typeof checkout !== "string") return checkout;
  return gitAnswer(() =>
    operations.readCommitDiff({ checkout, sha, whitespace }),
  );
};

const isCommittedFile = (value: unknown): value is CommittedFile =>
  typeof value === "object" &&
  value !== null &&
  "path" in value &&
  typeof value.path === "string" &&
  "fingerprint" in value &&
  typeof value.fingerprint === "string";

const handleRepoCommitFiles: Handler = async (deps, request) => {
  if (request.method !== "POST") return notAllowed();
  const checkout = await readListedCheckout(deps, request);
  if (typeof checkout !== "string") return checkout;
  const payload =
    (await request.readJson()) as Partial<CommitFilesRequest> | null;
  const { message, headSha, branch } = payload ?? {};
  const files: unknown = payload?.files;
  if (typeof message !== "string") return bad("message must be a string");
  if (typeof headSha !== "string" || !isSha(headSha)) {
    return bad("headSha must be a commit sha");
  }
  if (branch !== null && typeof branch !== "string") {
    return bad("branch must be a name, or null on a detached HEAD");
  }
  if (!Array.isArray(files) || !files.every(isCommittedFile)) {
    return bad("files must each have a path and a fingerprint");
  }
  return gitAnswer(() =>
    deps.operations.commitFiles({
      cwd: checkout,
      message,
      headSha,
      branch,
      files,
    }),
  );
};

/**
 * `fetch=1` fetches first, so behind counts what the remote has now; a failed
 * fetch degrades into `fetchError`, never a refusal.
 */
const handleRepoStatus: Handler = async (
  { operations, configPath },
  request,
) => {
  if (request.method !== "GET") return notAllowed();
  const checkout = await readListedCheckout(
    { operations, configPath },
    request,
  );
  if (typeof checkout !== "string") return checkout;
  const fetch = request.query.get("fetch") === "1" ? "always" : "never";
  return gitAnswer(() => operations.readCheckoutSync({ checkout, fetch }));
};

/** Pull and Push refuse what the buttons hide, and git's own refusal is the 400. */
const syncHandler =
  (action: "pullCheckout" | "pushCheckout"): Handler =>
  async ({ operations, configPath }, request) => {
    if (request.method !== "POST") return notAllowed();
    const checkout = await readListedCheckout(
      { operations, configPath },
      request,
    );
    if (typeof checkout !== "string") return checkout;
    return gitAnswer(async () => {
      await operations[action](checkout);
      return { path: checkout };
    });
  };

/** The local branches and worktrees, from git alone: no network. */
const handleRepoBranches: Handler = async (
  { operations, configPath },
  request,
) => {
  if (request.method !== "GET") return notAllowed();
  const checkout = await readListedCheckout(
    { operations, configPath },
    request,
  );
  if (typeof checkout !== "string") return checkout;
  return gitAnswer(() => operations.readBranches(checkout));
};

/** What each worktree holds, read apart from the branches: one git call per worktree. */
const handleRepoWorktreeStatuses: Handler = async (
  { operations, configPath },
  request,
) => {
  if (request.method !== "GET") return notAllowed();
  const checkout = await readListedCheckout(
    { operations, configPath },
    request,
  );
  if (typeof checkout !== "string") return checkout;
  return gitAnswer(() => operations.readWorktreeStatuses(checkout));
};

/**
 * `text/event-stream` of what moved in a checkout: `git` when a ref or a HEAD
 * moved, `files` when a file git does not ignore changed, `watchError` once
 * when the watch stopped. Nothing runs git until something moved, so a screen
 * re-reads only then.
 */
const handleRepoWatch: Handler = async (deps, request) => {
  if (request.method !== "GET") return notAllowed();
  const roots = await readListedCheckoutRoots(deps, request);
  if (isAnswer(roots)) return roots;
  return {
    status: 200,
    body: null,
    events: (write) => {
      let closed = false;
      let stop: (() => void) | null = null;
      const reportError = (error: unknown): void => {
        if (!closed) {
          write(formatEvent("watchError", { error: errorMessage(error) }));
        }
      };
      const heartbeat = setInterval(() => {
        write(heartbeatFrame);
      }, heartbeatMs);
      deps.operations
        .watchCheckout({
          mainCheckout: roots.mainCheckout,
          checkout: roots.checkout,
          onChange: (change) => {
            if (!closed) write(formatEvent(change, {}));
          },
          onError: reportError,
        })
        .then((stopWatch) => {
          if (closed) stopWatch();
          else stop = stopWatch;
        })
        .catch(reportError);
      return () => {
        closed = true;
        clearInterval(heartbeat);
        stop?.();
      };
    },
  };
};

/** GitHub's open pull requests of a repository; GitHub's failure is the 400. */
const handleRepoPulls: Handler = async ({ transport, operations }, request) => {
  if (request.method !== "GET") return notAllowed();
  const repo = request.query.get("repo") ?? "";
  if (!ownerRepoPattern.test(repo)) return bad("repo must be owner/repo");
  return gitAnswer(() => operations.fetchOpenPullRequests(transport, repo));
};

/** A local branch's pull requests, a reused name's older ones left out; GitHub's failure is the 400. */
const handleBranchPulls: Handler = async (deps, request) => {
  if (request.method !== "GET") return notAllowed();
  const branch = request.query.get("branch") ?? "";
  if (branch.trim() === "") return bad("branch must name a local branch");
  const checkout = await readListedCheckout(deps, request);
  if (typeof checkout !== "string") return checkout;
  const ownerRepo = request.query.get("repo") ?? "";
  return gitAnswer(async (): Promise<BranchPullRequestsResponse> => {
    const candidates = await deps.operations.fetchBranchPullRequests(
      deps.transport,
      ownerRepo,
      branch,
    );
    return {
      pullRequests: await deps.operations.linkBranchPullRequests({
        checkout,
        branch,
        pullRequests: candidates,
      }),
    };
  });
};

const handleRepoSettledPulls: Handler = async (deps, request) => {
  if (request.method !== "GET") return notAllowed();
  const checkout = await readListedCheckout(deps, request);
  if (typeof checkout !== "string") return checkout;
  const ownerRepo = request.query.get("repo") ?? "";
  return gitAnswer(async () =>
    readSettledPullRequests({
      deps,
      ownerRepo,
      checkout,
      overview: await deps.operations.readBranches(checkout),
    }),
  );
};

const isBranchAtCommit = (
  value: unknown,
): value is BranchCleanupRequest["branches"][number] =>
  typeof value === "object" &&
  value !== null &&
  "name" in value &&
  typeof value.name === "string" &&
  "sha" in value &&
  typeof value.sha === "string";

/** GET reads the spent branches and what deleting each would lose; POST deletes the named ones. */
const handleRepoBranchCleanup: Handler = async (deps, request) => {
  if (request.method !== "GET" && request.method !== "POST") {
    return notAllowed();
  }
  const checkout = await readListedCheckout(deps, request);
  if (typeof checkout !== "string") return checkout;
  const cleanup = {
    deps,
    checkout,
    ownerRepo: request.query.get("repo") ?? "",
  };
  if (request.method === "GET") {
    return gitAnswer(() => readBranchCleanup(cleanup));
  }
  const payload =
    (await request.readJson()) as Partial<BranchCleanupRequest> | null;
  const branches: unknown = payload?.branches;
  if (!Array.isArray(branches) || !branches.every(isBranchAtCommit)) {
    return bad("branches must each have a name and a sha");
  }
  return gitAnswer(async (): Promise<BranchCleanupResultsResponse> => ({
    results: await cleanUpBranches(cleanup, branches),
  }));
};

const handleRepoBranchRestore: Handler = async (deps, request) => {
  if (request.method !== "POST") return notAllowed();
  const checkout = await readListedCheckout(deps, request);
  if (typeof checkout !== "string") return checkout;
  const payload =
    (await request.readJson()) as Partial<BranchRestoreRequest> | null;
  const names: unknown = payload?.names;
  if (
    !Array.isArray(names) ||
    !names.every((name) => typeof name === "string")
  ) {
    return bad("names must be the branches to restore");
  }
  return gitAnswer(async () => {
    await restoreBranches(deps, checkout, names);
    return { names };
  });
};

interface BranchPullRequestHeads {
  /** null on a detached HEAD */
  branch: string | null;
  /**
   * Every pull request of the branch's name, a reused name's older ones
   * included: each head's commits are on GitHub whoever's branch it was, so
   * all of them count as pushed.
   */
  heads: { number: number; sha: string }[];
  /** `heads` when they are the branch's, to tell its own from an older one's */
  candidates: BranchPullRequestCandidate[];
  pullRequestsError: string | null;
}

/**
 * The pull request heads of the checkout's branch, or of the pull request a
 * detached worktree was created for: GitHub keeps them after deleting the branch. GitHub failing proves nothing either way: no head is
 * then kept, and the unpushed count errs toward refusing.
 */
const readBranchPullRequestHeads = async (
  { transport, operations }: Pick<RouteDeps, "operations" | "transport">,
  ownerRepo: string,
  checkout: string,
): Promise<BranchPullRequestHeads> => {
  const branch = await operations.readHeadBranch(checkout);
  const none = { branch, heads: [], candidates: [], pullRequestsError: null };
  try {
    if (branch === null) {
      const number = pullRequestOfWorktreePath(checkout);
      if (number === null) return none;
      const { sha } = await operations.fetchPullRequestHead(transport, {
        ownerRepo,
        number,
      });
      return { ...none, heads: [{ number, sha }] };
    }
    const candidates = await operations.fetchBranchPullRequests(
      transport,
      ownerRepo,
      branch,
    );
    return { ...none, heads: candidates, candidates };
  } catch (error) {
    return { ...none, pullRequestsError: errorMessage(error) };
  }
};

const handleWorktreeStatus: Handler = async (deps, request) => {
  if (request.method !== "GET") return notAllowed();
  const checkout = await readListedCheckout(deps, request);
  if (typeof checkout !== "string") return checkout;
  const ownerRepo = request.query.get("repo") ?? "";
  return gitAnswer(async (): Promise<WorktreeRemovalStatusResponse> => {
    const { branch, heads, candidates, pullRequestsError } =
      await readBranchPullRequestHeads(deps, ownerRepo, checkout);
    const [status, pullRequests] = await Promise.all([
      deps.operations.readWorktreeRemovalStatus({
        worktree: checkout,
        pullRequestHeads: heads,
      }),
      branch === null
        ? []
        : deps.operations.linkBranchPullRequests({
            checkout,
            branch,
            pullRequests: candidates,
          }),
    ]);
    return { status, pullRequests, pullRequestsError };
  });
};

/**
 * A destructive command, so the worktree must be named, be one
 * `git worktree list` gives for a listed repository, and not be the main
 * checkout; every refusal is read again here, after the press. Answered once
 * git is done: the removal is uninterruptible, so a client that leaves does not
 * stop it halfway.
 */
const handleWorktreeRemove: Handler = async (deps, request) => {
  if (request.method !== "POST") return notAllowed();
  if (request.query.get("worktree") === null) {
    return bad("worktree must name the worktree to remove");
  }
  const checkout = await readListedCheckout(deps, request);
  if (typeof checkout !== "string") return checkout;
  const ownerRepo = request.query.get("repo") ?? "";
  const payload =
    (await request.readJson()) as Partial<WorktreeRemovalRequest> | null;
  const deleteBranch = payload?.deleteBranch === true;
  return gitAnswer(async () => {
    const { heads } = await readBranchPullRequestHeads(
      deps,
      ownerRepo,
      checkout,
    );
    const plan = await deps.operations.prepareWorktreeRemoval({
      worktree: checkout,
      pullRequestHeads: heads,
      deleteBranch,
    });
    return deps.operations.completeWorktreeRemoval(plan);
  });
};

const readWorktreeSource = async (
  { operations, transport }: Pick<RouteDeps, "operations" | "transport">,
  ownerRepo: string,
  request: WorktreeCreationRequest,
): Promise<WorktreeSource> => {
  if ("branch" in request) return { kind: "branch", name: request.branch };
  const number = request.pullRequest;
  // whether it is a fork's decides if its hooks run: GitHub's answer, never the request's
  const { branch, fork } = await operations.fetchPullRequestHead(transport, {
    ownerRepo,
    number,
  });
  return fork === null
    ? { kind: "originBranch", name: branch }
    : { kind: "fork", number };
};

const worktreeCreationRequestOf = (
  payload: unknown,
): WorktreeCreationRequest | null => {
  if (typeof payload !== "object" || payload === null) return null;
  if ("branch" in payload) {
    return typeof payload.branch === "string" && payload.branch !== ""
      ? { branch: payload.branch }
      : null;
  }
  return "pullRequest" in payload &&
    typeof payload.pullRequest === "number" &&
    Number.isSafeInteger(payload.pullRequest) &&
    payload.pullRequest > 0
    ? { pullRequest: payload.pullRequest }
    : null;
};

/** Answered once the repository's hook is done: it goes on if the client leaves. */
const handleWorktreeCreate: Handler = async (deps, request) => {
  if (request.method !== "POST") return notAllowed();
  const roots = await readListedCheckoutRoots(deps, request);
  if (isAnswer(roots)) return roots;
  const creation = worktreeCreationRequestOf(await request.readJson());
  if (creation === null) {
    return bad("name either a branch or a pull request number");
  }
  const ownerRepo = request.query.get("repo") ?? "";
  return gitAnswer(async () =>
    deps.operations.createWorktree({
      cwd: roots.mainCheckout,
      source: await readWorktreeSource(deps, ownerRepo, creation),
    }),
  );
};

const handlePrDetail: Handler = async ({ transport, operations }, request) => {
  if (request.method !== "GET") return notAllowed();
  const read = readRef(request);
  if (isAnswer(read)) return read;
  const part = request.query.get("part");
  if (!isPullRequestPart(part)) return bad(`unknown part ${String(part)}`);
  return ok(await operations.fetchPullRequestPart(transport, read.ref, part));
};

const handlePrCandidates: Handler = async (
  { transport, operations },
  request,
) => {
  if (request.method !== "GET") return notAllowed();
  const read = readRef(request);
  if (isAnswer(read)) return read;
  return ok(await operations.fetchPullRequestCandidates(transport, read.ref));
};

const handlePrRevisions: Handler = async (
  { transport, operations },
  request,
) => {
  if (request.method !== "GET") return notAllowed();
  const read = readRef(request);
  if (isAnswer(read)) return read;
  const subjectId = request.query.get("subject") ?? "";
  if (subjectId === "") return bad("subject must be a node id");
  return ok(await operations.fetchPullRequestRevisions(transport, subjectId));
};

const handlePrEdit: Handler = async (
  { transport, operations, reviewflow },
  request,
) => {
  if (request.method !== "POST") return notAllowed();
  const payload =
    (await request.readJson()) as Partial<EditPullRequestRequest> | null;
  const ref = pullRequestRefOf(payload?.ownerRepo, payload?.number);
  if (typeof ref === "string") return bad(ref);
  const edit = operations.parsePullRequestEdit(payload?.edit);
  if (typeof edit === "string") return bad(edit);
  const followUpError = await operations.editPullRequest(
    transport,
    { ...ref, edit },
    {
      onReviewSubmitted: (reviewer) => {
        reviewflow.reviewSubmitted({ ...ref, reviewer });
      },
    },
  );
  const body: EditPullRequestResponse = { edited: edit.kind, followUpError };
  return ok(body);
};

/**
 * The lines of a streamed diff: a `{ step }` line for each progress report of
 * `run`, then exactly one terminal line, `run`'s own (`{ result }` or
 * `{ refused }`) or `{ error }` when it threw. A long fetch takes tens of
 * seconds, which the reader would otherwise wait out with no sign of life.
 */
async function* streamLines(
  run: (onStep: (step: DiffStep) => void) => Promise<object>,
): AsyncGenerator<object> {
  const pending: object[] = [];
  const state: { finished: boolean; wake: (() => void) | null } = {
    finished: false,
    wake: null,
  };
  const notify = (): void => {
    state.wake?.();
    state.wake = null;
  };
  const task = run((step) => {
    pending.push({ step });
    notify();
  })
    .then(
      (last) => {
        pending.push(last);
      },
      (error: unknown) => {
        pending.push({ error: errorMessage(error) });
      },
    )
    .finally(() => {
      state.finished = true;
      notify();
    });
  for (;;) {
    while (pending.length > 0) yield pending.shift()!;
    if (state.finished) break;
    await new Promise<void>((resolve) => {
      state.wake = resolve;
    });
  }
  await task;
}

const handlePrDiff: Handler = async (
  { transport, operations, configPath },
  request,
) => {
  if (request.method !== "GET") return notAllowed();
  const read = readRef(request);
  if (isAnswer(read)) return read;
  const { ref } = read;
  const whitespace = request.query.get("whitespace") ?? "show";
  if (!isDiffWhitespace(whitespace)) {
    return bad("whitespace must be hide or show");
  }
  const head = request.query.get("head") ?? "";
  const base = request.query.get("base") ?? "";
  if (!isSha(head) || !isSha(base)) {
    return bad("head and base must be commit shas");
  }

  // no clone and no API diff for a repository the user did not point at
  const resolved = await resolveCheckout(configPath, ref.ownerRepo);
  if ("refused" in resolved) {
    return request.query.get("stream") === "1"
      ? {
          status: 200,
          body: null,
          lines: streamLines(() => Promise.resolve(resolved)),
        }
      : ok(resolved);
  }
  const readDiff = (
    onStep?: (step: DiffStep) => void,
  ): Promise<PullRequestDiffResponse> =>
    operations.readPullRequestDiff({
      checkout: resolved.checkout,
      transport,
      ref,
      head,
      base,
      whitespace,
      ...(onStep === undefined ? {} : { onStep }),
      ...(request.signal === undefined ? {} : { signal: request.signal }),
    });
  if (request.query.get("stream") === "1") {
    return {
      status: 200,
      body: null,
      lines: streamLines(async (onStep) => ({
        result: await readDiff(onStep),
      })),
    };
  }
  return ok(await readDiff());
};

const handlePrFile: Handler = async ({ operations, configPath }, request) => {
  if (request.method !== "GET") return notAllowed();
  const read = readRef(request);
  if (isAnswer(read)) return read;
  const sha = request.query.get("sha") ?? "";
  const path = request.query.get("path") ?? "";
  if (!isSha(sha)) return bad("sha must be a commit sha");
  if (path === "") return bad("path is required");
  const resolved = await resolveCheckout(configPath, read.ref.ownerRepo);
  if ("refused" in resolved) return bad(resolved.refused.detail);
  const body: PullRequestFileContentsResponse = {
    contents: await operations.readFileAtSha(resolved.checkout, sha, path),
  };
  return ok(body);
};

const handlePrReadingOrder: Handler = async (
  { operations, configPath, closing },
  request,
) => {
  if (request.method !== "GET") return notAllowed();
  const read = readRef(request);
  if (isAnswer(read)) return read;
  const head = request.query.get("head") ?? "";
  const base = request.query.get("base") ?? "";
  if (!isSha(head) || !isSha(base)) {
    return bad("head and base must be commit shas");
  }
  const resolved = await resolveCheckout(configPath, read.ref.ownerRepo);
  if ("refused" in resolved) return ok(resolved);
  return ok(
    await operations.readReadingOrder({
      checkout: resolved.checkout,
      head,
      base,
      ...(closing === undefined ? {} : { signal: closing }),
    }),
  );
};

const handlePrImpacts: Handler = async (
  { operations, configPath, closing },
  request,
) => {
  if (request.method !== "GET") return notAllowed();
  const read = readRef(request);
  if (isAnswer(read)) return read;
  const head = request.query.get("head") ?? "";
  const base = request.query.get("base") ?? "";
  if (!isSha(head) || !isSha(base)) {
    return bad("head and base must be commit shas");
  }
  const resolved = await resolveCheckout(configPath, read.ref.ownerRepo);
  if ("refused" in resolved) return ok(resolved);
  return ok(
    await operations.readImpacts({
      checkout: resolved.checkout,
      head,
      base,
      ...(closing === undefined ? {} : { signal: closing }),
    }),
  );
};

const handleToolsStatus: Handler = async ({ operations }, request) => {
  if (request.method !== "GET") return notAllowed();
  return ok(await operations.readToolsStatus());
};

const handleReviewflowStatus: Handler = ({ reviewflow }, request) =>
  Promise.resolve(
    request.method === "GET" ? ok(reviewflow.status()) : notAllowed(),
  );

/** the credentials file is reported, never replaced: 409 says why nothing was stored */
const credentialsFailure = (error: unknown): RouteAnswer | null =>
  (error as { code?: string }).code === credentialsUnreadableCode
    ? { status: 409, body: { error: errorMessage(error) } }
    : null;

const handleReviewflowToken: Handler = async ({ reviewflow }, request) => {
  try {
    if (request.method === "DELETE") return ok(reviewflow.clearToken());
    if (request.method !== "PUT") return notAllowed();
    const payload =
      (await request.readJson()) as Partial<SetReviewflowTokenRequest> | null;
    if (typeof payload?.url !== "string" || payload.url.trim() === "") {
      return bad("url is required");
    }
    if (typeof payload.token !== "string" || payload.token.trim() === "") {
      return bad("token must be a non-empty string");
    }
    return ok(
      await reviewflow.setToken({ url: payload.url, token: payload.token }),
    );
  } catch (error) {
    if ((error as { code?: string }).code === tokenRefusedCode) {
      return bad(errorMessage(error));
    }
    const failure = credentialsFailure(error);
    if (failure !== null) return failure;
    throw error;
  }
};

const handleReviewflowBoard: Handler = async ({ reviewflow }, request) => {
  if (request.method !== "GET") return notAllowed();
  try {
    return ok(await reviewflow.board(request.query.get("refresh") === "1"));
  } catch (error) {
    return (
      credentialsFailure(error) ?? {
        status: 502,
        body: { error: errorMessage(error) },
      }
    );
  }
};

const handleReviewflowClosed: Handler = async ({ reviewflow }, request) => {
  if (request.method !== "GET") return notAllowed();
  try {
    return ok(
      await reviewflow.closedPullRequests(request.query.get("account") || null),
    );
  } catch (error) {
    return (
      credentialsFailure(error) ?? {
        status: 502,
        body: { error: errorMessage(error) },
      }
    );
  }
};

const handleReviewflowPr: Handler = async ({ reviewflow }, request) => {
  if (request.method !== "GET") return notAllowed();
  const read = readRef(request);
  if (isAnswer(read)) return read;
  try {
    return ok(await reviewflow.pr(read.ref));
  } catch (error) {
    return (
      credentialsFailure(error) ?? {
        status: 502,
        body: { error: errorMessage(error) },
      }
    );
  }
};

const handleEvents: Handler = ({ reviewflow }, request) =>
  Promise.resolve(
    request.method === "GET"
      ? { status: 200, body: null, events: reviewflow.subscribe }
      : notAllowed(),
  );

const handlers: Record<string, Handler> = {
  [apiRoutes.toolsStatus]: handleToolsStatus,
  [apiRoutes.configFile]: handleConfigFile,
  [apiRoutes.configRepo]: handleConfigRepo,
  [apiRoutes.configRepoPathSuggestions]: handleRepoPathSuggestions,
  [apiRoutes.repos]: handleRepos,
  [apiRoutes.repoClone]: handleRepoClone,
  [apiRoutes.repoDiff]: handleRepoDiff,
  [apiRoutes.repoCommits]: handleRepoCommits,
  [apiRoutes.repoCommit]: handleRepoCommit,
  [apiRoutes.repoStatus]: handleRepoStatus,
  [apiRoutes.repoPull]: syncHandler("pullCheckout"),
  [apiRoutes.repoPush]: syncHandler("pushCheckout"),
  [apiRoutes.repoBranches]: handleRepoBranches,
  [apiRoutes.repoPulls]: handleRepoPulls,
  [apiRoutes.repoBranchPulls]: handleBranchPulls,
  [apiRoutes.repoSettledPulls]: handleRepoSettledPulls,
  [apiRoutes.repoWorktreeStatuses]: handleRepoWorktreeStatuses,
  [apiRoutes.repoWatch]: handleRepoWatch,
  [apiRoutes.repoWorktreeStatus]: handleWorktreeStatus,
  [apiRoutes.repoWorktreeRemove]: handleWorktreeRemove,
  [apiRoutes.repoWorktreeCreate]: handleWorktreeCreate,
  [apiRoutes.repoCommitFiles]: handleRepoCommitFiles,
  [apiRoutes.repoBranchCleanup]: handleRepoBranchCleanup,
  [apiRoutes.repoBranchRestore]: handleRepoBranchRestore,
  [apiRoutes.repoFiles]: handleRepoFiles,
  [apiRoutes.repoFile]: handleRepoFile,
  [apiRoutes.prDetail]: handlePrDetail,
  [apiRoutes.prCandidates]: handlePrCandidates,
  [apiRoutes.prRevisions]: handlePrRevisions,
  [apiRoutes.prEdit]: handlePrEdit,
  [apiRoutes.prDiff]: handlePrDiff,
  [apiRoutes.prFile]: handlePrFile,
  [apiRoutes.prReadingOrder]: handlePrReadingOrder,
  [apiRoutes.prImpacts]: handlePrImpacts,
  [apiRoutes.reviewflowStatus]: handleReviewflowStatus,
  [apiRoutes.reviewflowToken]: handleReviewflowToken,
  [apiRoutes.reviewflowBoard]: handleReviewflowBoard,
  [apiRoutes.reviewflowClosed]: handleReviewflowClosed,
  [apiRoutes.reviewflowPr]: handleReviewflowPr,
  [apiRoutes.events]: handleEvents,
};

/** null when the path is not an api route the server serves. */
export const routeApiRequest = (
  deps: RouteDeps,
  request: RouteRequest,
): Promise<RouteAnswer> | null => {
  if (!Object.hasOwn(handlers, request.pathname)) return null;
  return handlers[request.pathname]!(deps, request);
};
