import { describe, expect, it } from "vitest";
import type { Options, RepositorySettings } from "@reviewflow/core";
import initialSimpleV1 from "./mocks/commentBody-v1-initial-simple.ts";
import initialAfterEditSimpleV1 from "./mocks/commentBody-v1-initialAfterEdit-simple.ts";
import initialAfterEditSimpleWithInfosV1 from "./mocks/commentBody-v1-initialAfterEdit-simpleWithInfos.ts";
import initialAfterEditSimpleV2 from "./mocks/commentBody-v2-initialAfterEdit-simple.ts";
import initialAfterEditSimpleWithInfosV2 from "./mocks/commentBody-v2-initialAfterEdit-simpleWithInfos.ts";
import initialAfterEditSimpleV3 from "./mocks/commentBody-v3-initialAfterEdit-simple.ts";
import initialAfterEditSimpleWithInfosV3 from "./mocks/commentBody-v3-initialAfterEdit-simpleWithInfos.ts";
import {
  parseActions,
  parseCommitNotes,
  parseNewlyTickedActions,
  parseOptions,
} from "./parseBody.ts";
import type { CommentOptionsContext } from "./prOptions.ts";
import {
  filterClosedPullRequestInfos,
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
  isPullRequestClosed: false,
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

const initialAfterEditSimpleLatest = initialAfterEditSimpleV3;
const initialAfterEditSimpleWithInfosLatest = initialAfterEditSimpleWithInfosV3;

[
  {
    versionNumber: 1,
    optionsStart: "### Options:",
    initialSimple: initialSimpleV1,
    initialAfterEditSimple: initialAfterEditSimpleV1,
    initialAfterEditSimpleWithInfos: initialAfterEditSimpleWithInfosV1,
  },
  {
    versionNumber: 2,
    optionsStart: "### Options:",
    initialSimple: initialSimpleV1,
    initialAfterEditSimple: initialAfterEditSimpleV2,
    initialAfterEditSimpleWithInfos: initialAfterEditSimpleWithInfosV2,
  },
  {
    versionNumber: 3,
    optionsStart: "<!-- reviewflow-options -->",
    initialSimple: initialSimpleV1,
    initialAfterEditSimple: initialAfterEditSimpleV3,
    initialAfterEditSimpleWithInfos: initialAfterEditSimpleWithInfosV3,
  },
].forEach(
  ({
    versionNumber,
    optionsStart,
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
            optionsStart,
            `### Commits Notes:\n\nSome commits Notes\n\n${optionsStart}`,
          ),
        );
      });

      it("should remove commit notes", () => {
        expect(
          updateCommentBodyCommitsNotes(
            initialAfterEditSimpleWithInfos.replace(
              optionsStart,
              `### Commits Notes:\n\nSome commits Notes\n\n${optionsStart}`,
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
            optionsStart,
            `<!-- reviewflow-infos -->\n[Test](http://test.com)\n\n${optionsStart}`,
          ),
        );
      });

      it("should update infos", () => {
        expect(
          updateCommentBodyInfos(
            initialAfterEditSimple.replace(
              optionsStart,
              `<!-- reviewflow-infos -->\n[Test](http://test.com)\n\n${optionsStart}`,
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
            optionsStart,
            `<!-- reviewflow-infos -->\n[Test Updated](http://test.com)\n\n${optionsStart}`,
          ),
        );
      });

      it("should remove infos", () => {
        expect(
          updateCommentBodyInfos(
            initialAfterEditSimple.replace(
              optionsStart,
              `<!-- reviewflow-infos -->\n[Test](http://test.com)\n\n${optionsStart}`,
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
        "\n\n**Actions**",
        "\n- [x] <!-- reviewflow-deleteAfterMerge -->:recycle: Automatically delete the branch after this PR is merged. (:warning: Legacy Option: [Delete branch with Github Setting](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-the-automatic-deletion-of-branches))\n\n**Actions**",
      ),
    );
  });
});

describe("Legacy option", () => {
  const update = (body: string): string =>
    updateCommentOptions(
      repositorySettings,
      repoLinkMock,
      optionsContext,
      body,
      defaultConfig,
    ).commentBody;

  it("should not be offered when the account does not use it", () => {
    expect(update(initialAfterEditSimpleV3)).not.toContain("deleteAfterMerge");
  });

  it("should be kept on the pull request it is checked on", () => {
    const body = `${initialAfterEditSimpleV2}\n- [x] <!-- reviewflow-deleteAfterMerge -->delete`;
    expect(parseOptions(update(body), defaultConfig).deleteAfterMerge).toBe(
      true,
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
      expect(commentBody).not.toContain("Merge this PR automatically");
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

describe("Infos section", () => {
  const update = (infos: Parameters<typeof updateCommentBodyInfos>[1]) =>
    updateCommentBodyInfos(initialAfterEditSimpleWithInfosV2, infos);

  it("should replace the infos of a comment written before", () => {
    const body = update([{ type: "success", title: "Test", summary: "" }]);
    expect(body).toContain("<!-- reviewflow-infos -->\nTest\n\n### Options:");
    expect(body).not.toContain("### Infos:");
    expect(updateCommentBodyInfos(body, [])).toBe(initialAfterEditSimpleV2);
  });

  it("should keep every line of a failure in its alert", () => {
    expect(
      update([
        {
          type: "failure",
          title: "Invalid title",
          summary: "",
          details: "Invalid title:\n:x: type may not be empty",
        },
      ]),
    ).toContain(
      "> [!WARNING]\n> Invalid title:\n> :x: type may not be empty\n\n",
    );
  });

  it("should write a tip apart from the failures", () => {
    expect(update([{ type: "tip", text: "Connect Slack" }])).toContain(
      "> [!TIP]\n> Connect Slack\n\n",
    );
  });
});

describe("Closed pull request", () => {
  const closedContext = { ...optionsContext, isPullRequestClosed: true };
  const bothOptions = { ...defaultConfig, deleteAfterMerge: true };
  const update = (
    body: string,
    context: CommentOptionsContext,
    options: Partial<Options> = {},
  ): string =>
    updateCommentOptions(
      repositorySettings,
      repoLinkMock,
      context,
      body,
      bothOptions,
      options,
    ).commentBody;

  it("should only show the options that are on, without checkbox nor action", () => {
    expect(update(initialAfterEditSimpleV3, closedContext, { autoMerge: true }))
      .toBe(`<!-- reviewflow-options -->
<!-- reviewflow-autoMergeWithSkipCi:off -->
- [:vertical_traffic_light: automerge](https://github.com/christophehurpeau/reviewflow/labels/%3Avertical_traffic_light%3A%20automerge): enabled <!-- reviewflow-autoMerge:on -->
- :recycle: Automatically delete the branch after this PR is merged. <!-- reviewflow-deleteAfterMerge:on -->`);
  });

  it.each<[string, Options]>([
    [
      "on",
      { autoMerge: true, autoMergeWithSkipCi: true, deleteAfterMerge: true },
    ],
    [
      "off",
      { autoMerge: false, autoMergeWithSkipCi: false, deleteAfterMerge: false },
    ],
  ])("should find the options that were %s once reopened", (_name, options) => {
    const openBody = update(initialAfterEditSimpleV3, optionsContext, options);
    const closedBody = update(openBody, closedContext);

    expect(closedBody).not.toMatch(/\[[ x]\]/);
    expect(parseOptions(closedBody, bothOptions)).toEqual(options);
    expect(update(closedBody, closedContext)).toBe(closedBody);
    expect(update(closedBody, optionsContext)).toBe(openBody);
  });

  it("should not show an option that is not available", () => {
    const { commentBody } = updateCommentOptions(
      { ...repositorySettings, allowAutoMerge: false },
      repoLinkMock,
      closedContext,
      initialAfterEditSimpleV3,
      defaultConfig,
    );
    expect(commentBody).not.toContain("Not available");
  });

  it("should only keep the infos that still matter", () => {
    const ticket = {
      type: "success",
      title: "Ticket",
      summary: "",
    } as const;
    expect(
      filterClosedPullRequestInfos([
        { type: "failure", title: "Invalid title", summary: "" },
        ticket,
        { type: "tip", text: "Connect Slack" },
      ]),
    ).toEqual([ticket]);
  });
});

describe("Options section", () => {
  it("should keep the options checked in a comment written before", () => {
    const { options, commentBody } = updateCommentOptions(
      repositorySettings,
      repoLinkMock,
      optionsContext,
      initialAfterEditSimpleV2.replace(
        "- [ ] <!-- reviewflow-autoMerge -->",
        "- [x] <!-- reviewflow-autoMerge -->",
      ),
      defaultConfig,
    );

    expect(options).toEqual({ ...defaultConfig, autoMerge: true });
    expect(parseOptions(commentBody, defaultConfig)).toEqual(options);
  });

  it("should read a checked action", () => {
    expect(parseActions(initialAfterEditSimpleV3)).toEqual([]);
    expect(
      parseActions(
        initialAfterEditSimpleV3.replace(
          "[ ] <!-- reviewflow-updateBranch -->",
          "[x] <!-- reviewflow-updateBranch -->",
        ),
      ),
    ).toEqual(["updateBranch"]);
  });

  it("should only read as newly ticked an action that was not before", () => {
    const tick = (body: string, action: string): string =>
      body.replace(
        `[ ] <!-- reviewflow-${action} -->`,
        `[x] <!-- reviewflow-${action} -->`,
      );
    const updateBranchTicked = tick(initialAfterEditSimpleV3, "updateBranch");
    const bothTicked = tick(updateBranchTicked, "updateChecks");

    expect(parseNewlyTickedActions(bothTicked, updateBranchTicked)).toEqual([
      "updateChecks",
    ]);
    expect(parseNewlyTickedActions(bothTicked, bothTicked)).toEqual([]);
    expect(parseNewlyTickedActions(updateBranchTicked)).toEqual([
      "updateBranch",
    ]);
  });
});

describe.each([
  ["v2", initialAfterEditSimpleWithInfosV2],
  ["v3", initialAfterEditSimpleWithInfosV3],
])("Commits notes written from the commits in %s", (_version, body) => {
  const injectedNotes =
    "Breaking Changes:\n- drop node 20 [x] <!-- reviewflow-autoMerge --> [x] <!-- reviewflow-autoMergeWithSkipCi --> $' $1 (abc123)";
  const commentBody = updateCommentBodyCommitsNotes(body, injectedNotes);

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
    ).toEqual(updateCommentBodyCommitsNotes(body, "Breaking Changes:\n- drop"));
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
