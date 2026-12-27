import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReviewflowPr } from "@reviewflow/core";
import { enableAutoMergeAsUser } from "./enableAutoMergeAsUser.ts";

const { pullsGet, addLabels, graphql, octokitOptions } = vi.hoisted(() => ({
  pullsGet: vi.fn(),
  addLabels: vi.fn(),
  graphql: vi.fn(),
  octokitOptions: vi.fn(),
}));

vi.mock("@octokit/rest", () => ({
  Octokit: class {
    pulls = { get: pullsGet };
    issues = { addLabels };
    graphql = graphql;
    constructor(options: unknown) {
      octokitOptions(options);
    }
  },
}));

const token = "gho_secret-token";

const pr = {
  _id: "pr-id",
  account: { id: 1, login: "org", type: "Organization" },
  repo: { id: 2, name: "repo" },
  pr: { number: 412 },
} as unknown as ReviewflowPr;

const commitMessage = { title: "feat: ship it (#412)", body: "Closes #3" };

/** what octokit throws: the request it sent, authorization header included */
const requestError = (status: number, message?: string) =>
  Object.assign(new Error(message ?? "failed"), {
    status,
    request: { headers: { authorization: `token ${token}` } },
    response: { data: { message } },
  });

const graphqlRefusal = (errors: { type?: string; message: string }[]) =>
  Object.assign(new Error(errors.map(({ message }) => message).join(", ")), {
    name: "GraphqlResponseError",
    errors,
    request: { headers: { authorization: `token ${token}` } },
  });

const enable = (labelToAdd?: string, headSha: string | null = "head-sha") =>
  enableAutoMergeAsUser(token, pr, { commitMessage, headSha, labelToAdd });

describe("enableAutoMergeAsUser", () => {
  beforeEach(() => {
    pullsGet.mockReset();
    pullsGet.mockResolvedValue({
      data: { node_id: "PR_node", head: { sha: "head-sha" } },
    });
    addLabels.mockReset();
    addLabels.mockResolvedValue({});
    graphql.mockReset();
    graphql.mockResolvedValue({});
  });

  it("enables a squash auto-merge with the user's token and reviewflow's commit message", async () => {
    await enable();

    expect(octokitOptions).toHaveBeenCalledWith({ auth: token });
    expect(pullsGet).toHaveBeenCalledWith({
      owner: "org",
      repo: "repo",
      pull_number: 412,
    });
    expect(graphql).toHaveBeenCalledWith(
      expect.stringContaining("mergeMethod: SQUASH"),
      {
        id: "PR_node",
        commitHeadline: "feat: ship it (#412)",
        commitBody: "Closes #3",
        expectedHeadOid: "head-sha",
      },
    );
    expect(addLabels).not.toHaveBeenCalled();
  });

  it("changes nothing when the head is not the one the user saw", async () => {
    await expect(enable("skip-ci", "older-sha")).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });

    expect(addLabels).not.toHaveBeenCalled();
    expect(graphql).not.toHaveBeenCalled();
  });

  it("binds it to the head read when reviewflow knew none", async () => {
    await enable(undefined, null);

    expect(graphql).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ expectedHeadOid: "head-sha" }),
    );
  });

  it("adds the label before the auto-merge", async () => {
    await enable("skip-ci");

    expect(addLabels).toHaveBeenCalledWith({
      owner: "org",
      repo: "repo",
      issue_number: 412,
      labels: ["skip-ci"],
    });
    expect(addLabels.mock.invocationCallOrder[0]).toBeLessThan(
      graphql.mock.invocationCallOrder[0]!,
    );
  });

  it("enables nothing when github refuses the label", async () => {
    addLabels.mockRejectedValue(requestError(403, "Must have triage rights"));

    await expect(enable("skip-ci")).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Must have triage rights",
    });
    expect(graphql).not.toHaveBeenCalled();
  });

  it("asks to sign in again on a 401, without the token in what it throws", async () => {
    pullsGet.mockRejectedValue(requestError(401, "Bad credentials"));

    const error: unknown = await enable().catch((error: unknown) => error);

    expect(error).toMatchObject({
      code: "UNAUTHENTICATED",
      message: "Your github authorization expired, sign in again",
    });
    expect(JSON.stringify(error)).not.toContain(token);
    expect(error).not.toHaveProperty("request");
  });

  it("forwards github's message on a 403", async () => {
    pullsGet.mockRejectedValue(
      requestError(403, "Resource protected by organization SAML enforcement"),
    );

    await expect(enable()).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Resource protected by organization SAML enforcement",
    });
  });

  it("says to merge right away a pull request github can already merge", async () => {
    graphql.mockRejectedValue(
      graphqlRefusal([
        { type: "UNPROCESSABLE", message: "Pull request is in clean status" },
      ]),
    );

    await expect(enable()).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "This pull request can be merged right away: merge it on github",
    });
  });

  it("forwards github's graphql refusal, never the error itself", async () => {
    graphql.mockRejectedValue(
      graphqlRefusal([
        {
          type: "FORBIDDEN",
          message: "Viewer does not have permission to enable auto-merge",
        },
      ]),
    );

    const error: unknown = await enable().catch((error: unknown) => error);

    expect(error).toMatchObject({
      code: "FORBIDDEN",
      message: "Viewer does not have permission to enable auto-merge",
    });
    expect(error).not.toHaveProperty("request");
  });

  it("rethrows what is not a github answer", async () => {
    const failure = new TypeError("boom");
    pullsGet.mockRejectedValue(failure);

    await expect(enable()).rejects.toBe(failure);
  });
});
