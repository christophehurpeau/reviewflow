import { describe, expect, it } from "vitest";
import { createCommitMessage } from "./createCommitMessage.ts";
import type { ParsedBody } from "./utils/body/parseBody.ts";

describe(createCommitMessage.name, () => {
  it("should create title based on pr title and number", () => {
    const mockPullRequest: any = {
      number: 1,
      title: "feat: pr title",
    };

    const mockParsedBody: ParsedBody = {
      commitNotes: "",
      options: {
        autoMerge: true,
        autoMergeWithSkipCi: false,
        deleteAfterMerge: false,
      },
    };

    const [title, body] = createCommitMessage({
      pullRequest: mockPullRequest,
      parsedBody: mockParsedBody,
      options: mockParsedBody.options,
    });

    expect(title).toBe("feat: pr title (#1)");
    expect(body).toBe("");
  });

  it("should add [skip-ci] when option is passed", () => {
    const mockPullRequest: any = {
      number: 1,
      title: "feat: pr title",
    };

    const mockParsedBody: ParsedBody = {
      commitNotes: "",
      options: {
        autoMerge: true,
        autoMergeWithSkipCi: true,
        deleteAfterMerge: false,
      },
    };

    const [title, body] = createCommitMessage({
      pullRequest: mockPullRequest,
      parsedBody: mockParsedBody,
      options: mockParsedBody.options,
    });

    expect(title).toBe("feat: pr title [skip ci] (#1)");
    expect(body).toBe("");
  });

  it("should add breaking changes in body", () => {
    const mockPullRequest: any = {
      number: 1,
      title: "feat: pr title",
    };

    const mockParsedBody: ParsedBody = {
      commitNotes: "",
      options: {
        autoMerge: true,
        autoMergeWithSkipCi: false,
        deleteAfterMerge: false,
      },
    };

    const [title, body] = createCommitMessage({
      pullRequest: mockPullRequest,
      parsedBody: mockParsedBody,
      options: mockParsedBody.options,
    });

    expect(title).toBe("feat: pr title (#1)");
    expect(body).toBe("");
  });

  it("credits the co-authors after the commit notes", () => {
    const mockPullRequest: any = {
      number: 1,
      title: "feat: pr title",
    };

    const mockParsedBody: ParsedBody = {
      commitNotes: "Breaking Changes:\n- drop node 20 (abc123)",
      options: {
        autoMerge: true,
        autoMergeWithSkipCi: false,
        deleteAfterMerge: false,
      },
    };

    const [, body] = createCommitMessage({
      pullRequest: mockPullRequest,
      parsedBody: mockParsedBody,
      options: mockParsedBody.options,
      coAuthors: [{ name: "Pair", email: "pair@example.com" }],
    });

    expect(body).toBe(
      "BREAKING CHANGE: drop node 20 \n\nCo-authored-by: Pair <pair@example.com>",
    );
  });

  it("writes the co-authors alone without commit notes", () => {
    const mockPullRequest: any = {
      number: 1,
      title: "feat: pr title",
    };

    const mockParsedBody: ParsedBody = {
      commitNotes: "",
      options: {
        autoMerge: true,
        autoMergeWithSkipCi: false,
        deleteAfterMerge: false,
      },
    };

    const [, body] = createCommitMessage({
      pullRequest: mockPullRequest,
      parsedBody: mockParsedBody,
      options: mockParsedBody.options,
      coAuthors: [{ name: "Pair", email: "pair@example.com" }],
    });

    expect(body).toBe("Co-authored-by: Pair <pair@example.com>");
  });
});
