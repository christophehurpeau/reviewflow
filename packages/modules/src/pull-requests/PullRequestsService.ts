import type {
  EditPullRequestRequest,
  EditPullRequestResponse,
  PullRequestCandidatesResponse,
  PullRequestDiffResponse,
  PullRequestPart,
  PullRequestPartResponse,
  PullRequestRef,
  PullRequestRevisionsResponse,
  ReviewflowPrResponse,
} from "@reviewflow/sdk";

export interface GetPullRequestPartParams extends PullRequestRef {
  part: PullRequestPart;
}

export interface GetPullRequestRevisionsParams extends PullRequestRef {
  /** the GraphQL node id of a description, a comment or a review */
  subjectId: string;
}

export interface GetPullRequestDiffParams extends PullRequestRef {
  head: string;
  base: string;
}

/**
 * One pull request of a repository of the user's accounts. Everything but
 * `getReviewflowPr` is read from and written to GitHub with the user's own
 * authorization: it spends their rate limit, and GitHub decides what they see.
 */
export interface PullRequestsService {
  queries: Record<never, never>;
  operations: {
    /** what reviewflow holds: `pr` is null for a pull request it never handled */
    getReviewflowPr: (params: PullRequestRef) => Promise<ReviewflowPrResponse>;
    getPart: (
      params: GetPullRequestPartParams,
    ) => Promise<PullRequestPartResponse<PullRequestPart>>;
    getCandidates: (
      params: PullRequestRef,
    ) => Promise<PullRequestCandidatesResponse>;
    getRevisions: (
      params: GetPullRequestRevisionsParams,
    ) => Promise<PullRequestRevisionsResponse>;
    getDiff: (
      params: GetPullRequestDiffParams,
    ) => Promise<PullRequestDiffResponse>;
    edit: (params: EditPullRequestRequest) => Promise<EditPullRequestResponse>;
  };
}
