import { describe, expect, it } from "vitest";
import { createPrLintRules } from "./prLintRules.ts";

const descriptionRule = createPrLintRules({
  requireDescription: true,
  suggestBranchName: false,
}).body?.[0];

describe("requireDescription", () => {
  it("should fail with empty description", () => {
    expect(
      descriptionRule?.createStatusInfo(
        ["", ""],
        {} as any,
        false,
        "repositoryName",
      ),
    ).toEqual({
      summary: "The PR body should not be empty",
      title: "Body is empty",
      type: "failure",
    });
  });
  it("should success with not empty description", () => {
    expect(
      descriptionRule?.createStatusInfo(
        ["", "something"],
        {} as any,
        false,
        "repositoryName",
      ),
    ).toEqual(null);
  });
  it("should fail on empty template description", () => {
    expect(
      descriptionRule?.createStatusInfo(
        [
          "",
          `### Context

    <!-- Explain here why this PR is needed -->

    ### Solution

    <!-- Explain here the solution you chose for this -->

    <!-- Uncomment this if you need a testing plan
    ### Testing plan
    - [ ] Test this
    - [ ] Test that
    -->`,
        ],
        {} as any,
        false,
        "repositoryName",
      ),
    ).toEqual({
      type: "failure",
      title: "Body has no meaningful content",
      summary: "The PR body should not contains only titles and comments",
    });
  });
  it("should success on filled template description", () => {
    expect(
      descriptionRule?.createStatusInfo(
        [
          "",
          `### Context

    This is the context

    ### Solution

    This is the solution

    <!-- Uncomment this if you need a testing plan
    ### Testing plan
    - [ ] Test this
    - [ ] Test that
    -->`,
        ],
        {} as any,
        false,
        "repositoryName",
      ),
    ).toEqual(null);
  });
  it("should keep the line following an empty title", () => {
    expect(
      descriptionRule?.createStatusInfo(
        ["", "##\nThis is the context"],
        {} as any,
        false,
        "repositoryName",
      ),
    ).toEqual(null);
  });
  it("should fail on a body made of empty titles", () => {
    expect(
      descriptionRule?.createStatusInfo(
        ["", "##\n  ###\n# Title"],
        {} as any,
        false,
        "repositoryName",
      ),
    ).toEqual({
      type: "failure",
      title: "Body has no meaningful content",
      summary: "The PR body should not contains only titles and comments",
    });
  });
  it("should run in linear time on a body of many blank lines", () => {
    const start = performance.now();
    descriptionRule?.createStatusInfo(
      ["", `x${" \n".repeat(32_768)}`],
      {} as any,
      false,
      "repositoryName",
    );
    expect(performance.now() - start).toBeLessThan(100);
  });
});

const jiraTicket = {
  statusName: "jira-issue",
  toolName: "Jira",
  noun: "issue",
  exampleKey: "ONK-0000",
  noTicketMarkers: ["[no issue]"],
  links: [
    { keyPrefix: "OD-", url: "https://gwjira.atlassian.net/browse/{key}" },
    { keyPrefix: "", url: "https://ornikar.atlassian.net/browse/{key}" },
  ],
  excludedRepositories: ["sandbox-*"],
};

const lintOptions = {
  requireDescription: false,
  suggestBranchName: false,
};

describe("titleTicket", () => {
  const rule = createPrLintRules({ ...lintOptions, titleTicket: jiraTicket })
    .title![0]!;
  const statusOf = (title: string, isPrFromBot = false, repo = "api") =>
    rule.createStatusInfo(
      rule.regExp.exec(title),
      { title },
      isPrFromBot,
      repo,
    );

  it("links the key with the first link whose prefix it starts with", () => {
    expect(statusOf("feat: x OD-12")).toEqual({
      type: "success",
      inBody: true,
      title: "✓ Jira issue: OD-12",
      summary: "[OD-12](https://gwjira.atlassian.net/browse/OD-12)",
      url: "https://gwjira.atlassian.net/browse/OD-12",
    });
    expect(statusOf("feat: x ONK-1")?.url).toBe(
      "https://ornikar.atlassian.net/browse/ONK-1",
    );
    expect(rule.status).toBe("jira-issue");
  });

  it("passes a marker, a bot and an excluded repository", () => {
    expect(statusOf("feat: x [no issue]")?.title).toBe("✓ No issue");
    expect(statusOf("feat: x", true)?.type).toBe("success");
    expect(statusOf("feat: x", false, "sandbox-1")?.type).toBe("success");
  });

  it("fails a title without key nor marker, naming both", () => {
    expect(statusOf("feat: x")).toEqual({
      type: "failure",
      title: "Title does not have Jira issue",
      summary: "The PR title should end with ONK-0000, or [no issue]",
    });
  });
});

describe("allowedBaseBranches", () => {
  const rule = createPrLintRules({
    ...lintOptions,
    allowedBaseBranches: {
      patterns: ["main", "main-*"],
      helpUrl: "https://example.com",
    },
  }).base![0]!;
  const statusOf = (base: string) =>
    rule.createStatusInfo(rule.regExp.exec(base), { title: "" }, false, "api");

  it("fails a base branch matching no pattern, linking the help", () => {
    expect(statusOf("main")).toBeNull();
    expect(statusOf("main-2024")).toBeNull();
    expect(statusOf("feature/x")).toMatchObject({
      type: "failure",
      url: "https://example.com",
    });
  });
});

describe("suggestBranchName", () => {
  const rule = createPrLintRules({
    ...lintOptions,
    suggestBranchName: true,
    titleTicket: jiraTicket,
  }).head![0]!;
  const statusOf = (head: string, title: string) =>
    rule.createStatusInfo(rule.regExp.exec(head), { title }, false, "api");

  it("suggests the branch name of the title, without the marker", () => {
    expect(statusOf("my-branch", "feat(api): add x [no issue]")?.title).toBe(
      '⚠️ Suggested branch name: "feat/api/add-x"',
    );
    expect(statusOf("feat/api/add-x", "feat(api): add x")?.title).toBe(
      "✓ The branch name matches PR title",
    );
  });
});
