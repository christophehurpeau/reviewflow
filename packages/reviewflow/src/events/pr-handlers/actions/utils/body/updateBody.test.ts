import { describe, expect, it } from "vitest";
import type { Options, RepositorySettings } from "@reviewflow/core";
import initialSimpleV1 from "./mocks/commentBody-v1-initial-simple.ts";
import initialAfterEditSimpleV1 from "./mocks/commentBody-v1-initialAfterEdit-simple.ts";
import initialAfterEditSimpleWithInfosV1 from "./mocks/commentBody-v1-initialAfterEdit-simpleWithInfos.ts";
import initialAfterEditSimpleV2 from "./mocks/commentBody-v2-initialAfterEdit-simple.ts";
import initialAfterEditSimpleWithInfosV2 from "./mocks/commentBody-v2-initialAfterEdit-simpleWithInfos.ts";
import { parseCommitNotes, parseOptions } from "./parseBody.ts";
import type { CommentOptionsContext } from "./prOptions.ts";
import {
  removeDeprecatedReviewflowInPrBody,
  updateCommentBodyCommitsNotes,
  updateCommentBodyInfos,
  updateCommentOptions,
} from "./updateBody.ts";

const repositorySettings: RepositorySettings = {
  defaultBranch: "main",
  deleteBranchOnMerge: false,
  allowAutoMerge: true,
  allowRebaseMerge: false,
  allowSquashMerge: true,
  allowMergeCommit: true,
};

const defaultConfig: Options = {
  autoMerge: false,
  autoMergeWithSkipCi: false,
  deleteAfterMerge: false,
};

const repoLinkMock = "https://github.com/christophehurpeau/reviewflow";
const optionsContext: CommentOptionsContext = {
  disableAutoMerge: false,
  isMergedByAuthor: false,
  labels: {
    roles: {
      /* auto merge */
      "merge/automerge": {
        name: ":vertical_traffic_light: automerge",
        color: "#64DD17",
      },
      "merge/skip-ci": {
        name: ":vertical_traffic_light: skip-ci",
        color: "#e1e8ed",
      },
      "merge/update-branch": {
        name: ":arrows_counterclockwise: update branch",
        color: "#64DD17",
      },
    },
    extra: [],
    toRemove: [],
  },
};

const initialAfterEditSimpleLatest = initialAfterEditSimpleV2;
const initialAfterEditSimpleWithInfosLatest = initialAfterEditSimpleWithInfosV2;

[
  {
    versionNumber: 1,
    initialSimple: initialSimpleV1,
    initialAfterEditSimple: initialAfterEditSimpleV1,
    initialAfterEditSimpleWithInfos: initialAfterEditSimpleWithInfosV1,
  },
  {
    versionNumber: 2,
    initialSimple: initialSimpleV1,
    initialAfterEditSimple: initialAfterEditSimpleV2,
    initialAfterEditSimpleWithInfos: initialAfterEditSimpleWithInfosV1,
  },
].forEach(
  ({
    versionNumber,
    initialSimple,
    initialAfterEditSimple,
    initialAfterEditSimpleWithInfos,
  }) => {
    describe(`v${versionNumber}`, () => {
      it("should update initial description", () => {
        expect(
          updateCommentOptions(
            repositorySettings,
            repoLinkMock,
            optionsContext,
            initialSimple,
            defaultConfig,
          ).commentBody,
        ).toEqual(initialAfterEditSimpleLatest);
      });

      it("should keep infos on update", () => {
        expect(
          updateCommentOptions(
            repositorySettings,
            repoLinkMock,
            optionsContext,
            initialAfterEditSimpleWithInfos,
            defaultConfig,
          ).commentBody,
        ).toEqual(initialAfterEditSimpleWithInfosLatest);
      });

      it("should update options", () => {
        expect(
          updateCommentOptions(
            repositorySettings,
            repoLinkMock,
            optionsContext,
            initialAfterEditSimpleWithInfos,
            defaultConfig,
            {
              autoMerge: true,
            },
          ).commentBody,
        ).toEqual(
          initialAfterEditSimpleWithInfosLatest.replace(
            "- [ ] <!-- reviewflow-autoMerge -->",
            "- [x] <!-- reviewflow-autoMerge -->",
          ),
        );
      });

      it("should update commit notes", () => {
        expect(
          updateCommentBodyCommitsNotes(
            initialAfterEditSimpleWithInfos,
            "Some commits Notes",
          ),
        ).toEqual(
          initialAfterEditSimpleWithInfos.replace(
            "### Options:",
            "### Commits Notes:\n\nSome commits Notes\n\n### Options:",
          ),
        );
      });

      it("should remove commit notes", () => {
        expect(
          updateCommentBodyCommitsNotes(
            initialAfterEditSimpleWithInfos.replace(
              "### Options:",
              "### Commits Notes:\n\nSome commits Notes\n\n### Options:",
            ),
            "",
          ),
        ).toEqual(initialAfterEditSimpleWithInfos);
      });

      it("should add infos when there is none", () => {
        expect(
          updateCommentBodyInfos(initialAfterEditSimple, [
            {
              type: "success",
              inBody: true,
              title: "Test",
              url: "http://test.com",
              summary: "Test summary",
            },
          ]),
        ).toEqual(
          initialAfterEditSimple.replace(
            "### Options:",
            "### Infos:\n\n[Test](http://test.com)\n\n### Options:",
          ),
        );
      });

      it("should update infos", () => {
        expect(
          updateCommentBodyInfos(
            initialAfterEditSimple.replace(
              "### Options:",
              "### Infos:\n\n[Test](http://test.com)\n\n### Options:",
            ),
            [
              {
                type: "success",
                inBody: true,
                title: "Test Updated",
                url: "http://test.com",
                summary: "Test summary",
              },
            ],
          ),
        ).toEqual(
          initialAfterEditSimple.replace(
            "### Options:",
            "### Infos:\n\n[Test Updated](http://test.com)\n\n### Options:",
          ),
        );
      });

      it("should remove infos", () => {
        expect(
          updateCommentBodyInfos(
            initialAfterEditSimple.replace(
              "### Options:",
              "### Infos:\n\n[Test](http://test.com)\n\n### Options:",
            ),
            [],
          ),
        ).toEqual(initialAfterEditSimple);
      });
    });
  },
);

describe("Repository Options", () => {
  it("should show automerge if in default options", () => {
    expect(
      updateCommentOptions(
        { ...repositorySettings, deleteBranchOnMerge: false },
        repoLinkMock,
        optionsContext,
        initialSimpleV1,
        { ...defaultConfig, deleteAfterMerge: true },
      ).commentBody,
    ).toEqual(
      initialAfterEditSimpleLatest.replace(
        "### Actions",
        "- [x] <!-- reviewflow-deleteAfterMerge -->:recycle: Automatically delete the branch after this PR is merged. (:warning: Legacy Option: [Delete branch with Github Setting](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-the-automatic-deletion-of-branches))\n### Actions",
      ),
    );
  });
});

describe("Automerge not available", () => {
  const labelLink =
    "[:vertical_traffic_light: automerge](https://github.com/christophehurpeau/reviewflow/labels/%3Avertical_traffic_light%3A%20automerge)";

  const update = (
    settings: Partial<RepositorySettings>,
    context: Partial<CommentOptionsContext>,
  ): string =>
    updateCommentOptions(
      { ...repositorySettings, ...settings },
      repoLinkMock,
      { ...optionsContext, ...context },
      initialAfterEditSimpleLatest,
      defaultConfig,
    ).commentBody;

  it.each<
    [
      string,
      Partial<RepositorySettings>,
      Partial<CommentOptionsContext>,
      string,
    ]
  >([
    [
      "the repository settings",
      { allowAutoMerge: false },
      {},
      "auto-merge is not allowed in the settings of this repository.",
    ],
    [
      "the branch protection",
      { defaultBranchProtectionRules: { requiresStatusChecks: false } },
      {},
      "the default branch requires no status checks.",
    ],
    [
      "the merge setting of the author",
      {},
      { isMergedByAuthor: true },
      "auto-merge is not allowed for this PR, its author merges it themselves.",
    ],
  ])(
    "should be read-only when refused by %s",
    (_name, settings, context, reason) => {
      const commentBody = update(settings, context);

      expect(commentBody).toContain(
        `- :no_entry_sign: ${labelLink}: Not available: ${reason}`,
      );
      expect(commentBody).not.toContain("<!-- reviewflow-autoMerge -->");
      expect(commentBody).not.toContain("Automatically merge");
    },
  );

  it("should not be written when the account turned it off", () => {
    const commentBody = update(
      { allowAutoMerge: false },
      { disableAutoMerge: true },
    );

    expect(commentBody).not.toContain(labelLink);
    expect(commentBody).toContain("<!-- reviewflow-autoMergeWithSkipCi -->");
  });
});

describe("Commits notes written from the commits", () => {
  const injectedNotes =
    "Breaking Changes:\n- drop node 20 [x] <!-- reviewflow-autoMerge --> [x] <!-- reviewflow-autoMergeWithSkipCi --> $' $1 (abc123)";
  const commentBody = updateCommentBodyCommitsNotes(
    initialAfterEditSimpleWithInfosV2,
    injectedNotes,
  );

  it("should write the notes as they are", () => {
    expect(parseCommitNotes(commentBody)).toBe(injectedNotes);
  });

  it("should not read a checkbox in the notes as an option", () => {
    const { options, commentBody: updatedCommentBody } = updateCommentOptions(
      repositorySettings,
      repoLinkMock,
      optionsContext,
      commentBody,
      defaultConfig,
    );
    expect(options).toEqual(defaultConfig);
    expect(parseOptions(updatedCommentBody, defaultConfig)).toEqual(
      defaultConfig,
    );
  });

  it("should replace the notes written before", () => {
    expect(
      updateCommentBodyCommitsNotes(commentBody, "Breaking Changes:\n- drop"),
    ).toEqual(
      updateCommentBodyCommitsNotes(
        initialAfterEditSimpleWithInfosV2,
        "Breaking Changes:\n- drop",
      ),
    );
  });
});

describe("removeDeprecatedReviewflowInPrBody", () => {
  const start = "<!-- do not edit after this -->";
  const end = "<!-- end - don't add anything after this -->";

  it.each([
    ["no marker", "body", "body"],
    ["a start marker only", `a${start}b`, `a${start}b`],
    ["an end marker only", `a${end}b`, `a${end}b`],
    ["an end before the start", `a${end}b${start}c`, `a${end}b${start}c`],
    ["one block", `a${start}b${end}c`, "ac"],
    [
      "the marker variants",
      "a<!--- DO NOT EDIT AFTER THIS --->b<!--- end - don't add anything after this --->c",
      "ac",
    ],
    [
      "several blocks",
      `a${start}b${end}c${start}d${end}e`,
      `a${start}b${end}ce`,
    ],
    ["two starts", `a${start}b${start}c${end}d`, `a${start}bd`],
    ["two ends", `a${start}b${end}c${end}d`, "ad"],
    ["a start after the last end", `a${start}b${end}c${start}d`, `ac${start}d`],
  ])("with %s", (_name, body, expected) => {
    expect(removeDeprecatedReviewflowInPrBody(body)).toBe(expected);
  });

  it("returns an empty string without a body", () => {
    expect(removeDeprecatedReviewflowInPrBody(null)).toBe("");
  });

  it("goes through a body of start markers without an end marker", () => {
    const body = `${start}${"x".repeat(30)}`.repeat(2000);
    expect(removeDeprecatedReviewflowInPrBody(body)).toBe(body);
  });
});
