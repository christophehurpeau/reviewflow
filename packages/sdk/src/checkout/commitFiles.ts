/** A file to commit, in the version the reader saw: `CheckoutBranchDiffResponse.fingerprints`. */
export interface CommittedFile {
  path: string;
  fingerprint: string;
}

/**
 * `POST /api/repos/commit-files?repo=<owner/repo>&worktree=<path>` — commits
 * these files alone, whatever else is staged. Refused when HEAD, the branch or
 * one of the files is no longer what the reader saw.
 */
export interface CommitFilesRequest {
  message: string;
  headSha: string;
  /** null on a detached HEAD */
  branch: string | null;
  files: CommittedFile[];
}

export interface CommitFilesResponse {
  sha: string;
}
