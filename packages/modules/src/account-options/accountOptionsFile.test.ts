import { describe, expect, test } from "vitest";
import type { AccountOptions } from "./AccountOptions.ts";
import { defaultAccountOptions } from "./AccountOptions.ts";
import type {
  AccountOptionsFile,
  AccountOptionsKnownRefs,
} from "./accountOptionsFile.ts";
import {
  parseAccountOptionsFile,
  resolveAccountOptionsFile,
  serializeAccountOptionsFile,
} from "./accountOptionsFile.ts";

const aquastats = { id: 360_665_669, name: "aquastats" };
const devs = { id: 9_061_546, name: "devs" };
const renovate = { id: 29_139_614, login: "renovate[bot]" };

const known: AccountOptionsKnownRefs = {
  repositories: [aquastats, { id: 1, name: "other" }],
  teams: [devs],
  users: [],
};

const fullOptions: AccountOptions = {
  autoAssignToCreator: true,
  cleanTitle: "conventionalCommit",
  lintPullRequestTitleWithConventionalCommit: [aquastats],
  requiresReviewRequest: true,
  approveOnLabel: [
    {
      labelNames: ["risk: low"],
      repositories: [aquastats],
      commitAuthorsTeams: [devs],
    },
    { labelNames: ["risk: none"], repositories: [aquastats] },
  ],
  autoApproveLabel: { authors: [renovate] },
};

const parseFile = (json: unknown): AccountOptionsFile => {
  const result = parseAccountOptionsFile(JSON.stringify(json));
  if (!result.valid) throw new Error(result.reason);
  return result.file;
};

describe("parseAccountOptionsFile", () => {
  test("gives the defaults for an empty object", () => {
    expect(parseFile({})).toEqual(defaultAccountOptions);
  });

  test("takes the default of a missing key only", () => {
    expect(parseFile({ requiresReviewRequest: true })).toEqual({
      ...defaultAccountOptions,
      requiresReviewRequest: true,
    });
  });

  test("reads back what the serializer writes", () => {
    expect(
      parseFile(JSON.parse(serializeAccountOptionsFile(fullOptions))),
    ).toEqual(fullOptions);
  });

  test("refuses content that is not JSON", () => {
    expect(parseAccountOptionsFile("{")).toEqual({
      valid: false,
      reason: "the file is not valid JSON",
    });
  });

  test.each([
    [[], "the file must hold an object"],
    [{ autoMerge: true }, "`autoMerge` is not an option"],
    [
      { approveOnLabel: [{ labelNames: [], repositories: [], teams: [] }] },
      "`approveOnLabel[0].teams` is not an option",
    ],
    [
      { autoApproveLabel: { authors: [{ login: "a", type: "Bot" }] } },
      "`autoApproveLabel.authors[0].type` is not an option",
    ],
  ])("refuses an unknown key: %j", (json, reason) => {
    expect(parseAccountOptionsFile(JSON.stringify(json))).toEqual({
      valid: false,
      reason,
    });
  });

  test.each([
    [
      { autoAssignToCreator: "yes" },
      "`autoAssignToCreator` must be true or false",
    ],
    [
      { cleanTitle: "conventional" },
      '`cleanTitle` must be true, false or "conventionalCommit"',
    ],
    [
      { lintPullRequestTitleWithConventionalCommit: "^aquastats$" },
      "`lintPullRequestTitleWithConventionalCommit` must be true, false or a list of repositories",
    ],
    [
      { lintPullRequestTitleWithConventionalCommit: [{ id: "1", name: "a" }] },
      "`lintPullRequestTitleWithConventionalCommit[0].id` must be a positive integer",
    ],
    [
      { approveOnLabel: [{ labelNames: ["risk: low"] }] },
      "`approveOnLabel[0].repositories` must be an array",
    ],
    [
      { approveOnLabel: [{ labelNames: [""], repositories: [] }] },
      "`approveOnLabel[0].labelNames[0]` must be a non-empty string",
    ],
    [
      { approveOnLabel: { labelNames: [""], repositories: [] } },
      "`approveOnLabel.labelNames[0]` must be a non-empty string",
    ],
    [
      { autoApproveLabel: { authors: [{ id: 1 }] } },
      "`autoApproveLabel.authors[0].login` must be a non-empty string",
    ],
    [{ approveOnLabel: null }, "`approveOnLabel` must be an array"],
  ])("refuses a wrong type: %j", (json, reason) => {
    expect(parseAccountOptionsFile(JSON.stringify(json))).toEqual({
      valid: false,
      reason,
    });
  });

  test("keeps an entry written with a name only, without an id", () => {
    expect(
      parseFile({
        approveOnLabel: [
          { labelNames: ["risk: low"], repositories: [{ name: "aquastats" }] },
        ],
      }).approveOnLabel,
    ).toEqual([
      { labelNames: ["risk: low"], repositories: [{ name: "aquastats" }] },
    ]);
  });

  test("reads a single rule written as an object as a list of one", () => {
    expect(
      parseFile({
        approveOnLabel: {
          labelNames: ["risk: low"],
          repositories: [aquastats],
          commitAuthorsTeams: [devs],
        },
      }).approveOnLabel,
    ).toEqual([
      {
        labelNames: ["risk: low"],
        repositories: [aquastats],
        commitAuthorsTeams: [devs],
      },
    ]);
  });
});

describe("serializeAccountOptionsFile", () => {
  test("writes ids next to names, every key in the order of the model", () => {
    expect(serializeAccountOptionsFile(fullOptions)).toBe(`{
  "autoAssignToCreator": true,
  "cleanTitle": "conventionalCommit",
  "lintPullRequestTitleWithConventionalCommit": [
    {
      "id": 360665669,
      "name": "aquastats"
    }
  ],
  "requiresReviewRequest": true,
  "approveOnLabel": [
    {
      "labelNames": [
        "risk: low"
      ],
      "repositories": [
        {
          "id": 360665669,
          "name": "aquastats"
        }
      ],
      "commitAuthorsTeams": [
        {
          "id": 9061546,
          "name": "devs"
        }
      ]
    },
    {
      "labelNames": [
        "risk: none"
      ],
      "repositories": [
        {
          "id": 360665669,
          "name": "aquastats"
        }
      ]
    }
  ],
  "autoApproveLabel": {
    "authors": [
      {
        "id": 29139614,
        "login": "renovate[bot]"
      }
    ]
  }
}
`);
  });

  test("leaves out the options that are not set", () => {
    expect(
      JSON.parse(serializeAccountOptionsFile(defaultAccountOptions)),
    ).toEqual(defaultAccountOptions);
  });
});

describe("resolveAccountOptionsFile", () => {
  test("resolves the entries written with a name only", () => {
    const file = parseFile({
      lintPullRequestTitleWithConventionalCommit: [{ name: "AquaStats" }],
      approveOnLabel: [
        {
          labelNames: ["risk: low"],
          repositories: [{ name: "aquastats" }],
          commitAuthorsTeams: [{ name: "devs" }],
        },
      ],
      autoApproveLabel: { authors: [{ login: "renovate[bot]" }] },
    });

    expect(
      resolveAccountOptionsFile(file, { ...known, users: [renovate] }),
    ).toEqual({
      resolved: true,
      hasResolvedNames: true,
      options: {
        ...defaultAccountOptions,
        lintPullRequestTitleWithConventionalCommit: [aquastats],
        approveOnLabel: [
          {
            labelNames: ["risk: low"],
            repositories: [aquastats],
            commitAuthorsTeams: [devs],
          },
        ],
        autoApproveLabel: { authors: [renovate] },
      },
    });
  });

  test("matches an entry with an id by its id, over a stale name", () => {
    const file = parseFile({
      approveOnLabel: [
        {
          labelNames: ["risk: low"],
          // renamed since, and its old name now taken by another repository
          repositories: [{ id: aquastats.id, name: "other" }],
          commitAuthorsTeams: [{ id: devs.id, name: "developers" }],
        },
      ],
      autoApproveLabel: { authors: [renovate] },
    });

    expect(
      resolveAccountOptionsFile(file, { ...known, users: [renovate] }),
    ).toEqual({
      resolved: true,
      hasResolvedNames: false,
      options: {
        ...defaultAccountOptions,
        approveOnLabel: [
          {
            labelNames: ["risk: low"],
            repositories: [aquastats],
            commitAuthorsTeams: [devs],
          },
        ],
        autoApproveLabel: { authors: [renovate] },
      },
    });
  });

  test("gives an author with an id the login GitHub has for it, to write back", () => {
    const file = parseFile({
      autoApproveLabel: { authors: [{ id: renovate.id, login: "chris" }] },
    });

    expect(
      resolveAccountOptionsFile(file, { ...known, users: [renovate] }),
    ).toEqual({
      resolved: true,
      hasResolvedNames: true,
      options: {
        ...defaultAccountOptions,
        autoApproveLabel: { authors: [renovate] },
      },
    });
  });

  test.each([
    [
      { lintPullRequestTitleWithConventionalCommit: [{ name: "unknown" }] },
      "no repository is named `unknown`",
    ],
    [
      {
        lintPullRequestTitleWithConventionalCommit: [
          { id: 42, name: "foreign" },
        ],
      },
      "repository 42 (`foreign`) is not one of the account",
    ],
    [
      {
        approveOnLabel: [
          { labelNames: [], repositories: [] },
          {
            labelNames: [],
            repositories: [],
            commitAuthorsTeams: [{ id: 42, name: "foreign" }],
          },
        ],
      },
      "team 42 (`foreign`) is not one of the account",
    ],
    [
      { autoApproveLabel: { authors: [{ login: "nobody" }] } },
      "no account has the login `nobody`",
    ],
    [
      { autoApproveLabel: { authors: [renovate] } },
      "no account has the id 29139614 (`renovate[bot]`)",
    ],
  ])("refuses an entry it cannot resolve: %j", (json, reason) => {
    expect(resolveAccountOptionsFile(parseFile(json), known)).toEqual({
      resolved: false,
      reason,
    });
  });
});
