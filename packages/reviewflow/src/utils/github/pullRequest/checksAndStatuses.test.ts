import { describe, expect, test } from "vitest";
import { getChecksAndStatusesForPullRequest } from "./checksAndStatuses.ts";

const createCheckRun = (index: number) => ({
  name: `check-${index}`,
  status: "completed",
  conclusion: "success",
  details_url: null,
  output: { title: null },
  check_suite: { id: 1 },
});

const createStatus = (index: number) => ({
  context: `status-${index}`,
  state: "success",
  description: null,
  target_url: null,
});

const createPageReader =
  <Item>(create: (index: number) => Item, count: number) =>
  ({ page = 1 }: { page?: number }): Item[] =>
    Array.from({ length: count }, (_, index) => create(index)).slice(
      (page - 1) * 100,
      page * 100,
    );

describe("getChecksAndStatusesForPullRequest", () => {
  test("reads every page of checks and statuses", async () => {
    const readCheckRuns = createPageReader(createCheckRun, 250);
    const readStatuses = createPageReader(createStatus, 200);
    const pullRequest: any = { head: { sha: "abc" } };
    const context: any = {
      repo: (params: object) => params,
      octokit: {
        rest: {
          checks: {
            listForRef: (params: object) =>
              Promise.resolve({ data: { check_runs: readCheckRuns(params) } }),
          },
          repos: {
            getCombinedStatusForRef: (params: object) =>
              Promise.resolve({ data: { statuses: readStatuses(params) } }),
          },
        },
      },
    };

    const { checksConclusionRecord, statusesConclusionRecord } =
      await getChecksAndStatusesForPullRequest(context, pullRequest, {} as any);

    expect(Object.keys(checksConclusionRecord)).toHaveLength(250);
    expect(Object.keys(statusesConclusionRecord)).toHaveLength(200);
  });
});
