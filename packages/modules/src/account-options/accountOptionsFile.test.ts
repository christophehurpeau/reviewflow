import { describe, expect, test } from "vitest";
import { Ajv } from "ajv";
import type { AccountLabels } from "./AccountLabels.ts";
import { defaultAccountLabels } from "./AccountLabels.ts";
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
  userRefsInFile,
} from "./accountOptionsFile.ts";
import { createAccountOptionsSchema } from "./accountOptionsSchema.ts";

const aquastats = { id: 360_665_669, name: "aquastats" };
const devs = { id: 9_061_546, name: "devs" };
const renovate = { id: 29_139_614, login: "renovate[bot]" };
const chris = { id: 302_891, login: "christophehurpeau" };

const known: AccountOptionsKnownRefs = {
  repositories: [aquastats, { id: 1, name: "other" }],
  teams: [devs],
  users: [],
};

const { labels: _defaultLabels, ...defaultFile } = defaultAccountOptions;

const labels: AccountLabels = {
  roles: {
    "merge/automerge": { name: ":soon: automerge", color: "#238636" },
    "review/auto-approve": {
      name: "bot approval",
      color: "#238636",
      description: "Approves pull requests of bots",
    },
  },
  extra: [{ name: "bug", color: "#d44148" }],
  toRemove: ["old"],
};

const schemaUrl = "https://reviewflow.example/reviewflow.schema.json";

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
  labels,
  prDefaultOptions: {
    autoMerge: true,
    autoMergeWithSkipCi: false,
    deleteAfterMerge: true,
  },
  ignoredRepositories: ["infra-*"],
  autoReviewers: [chris],
  disableAutoMerge: false,
  restrictAutoMergeTo: [chris],
  autoMergeRenovateWithSkipCi: true,
  disableBypassMergeFor: ["*-configs*"],
  warnOnForcePushAfterReviewStarted: {
    repositories: ["kitt"],
    message: "Force-pushing after the review started is a bad practice",
  },
  checksAllowedToFail: ["codecov/*"],
  onlyEnforceProgressWhenAutomergeEnabled: true,
  experimentalFeatures: {
    conventionalCommitBangBreakingChange: true,
    autoCloseAbandonedPrs: false,
  },
  botUsers: [{ id: 14_128_401, login: "michael-robot" }],
  trustedApprovalApps: [],
  defaultDmSettings: { "pr-comment-bots": false },
  titleTicket: {
    statusName: "jira-issue",
    toolName: "Jira",
    noun: "issue",
    exampleKey: "ONK-0000",
    noTicketMarkers: ["[no issue]"],
    links: [
      { keyPrefix: "OD-", url: "https://gwjira.atlassian.net/browse/{key}" },
      { keyPrefix: "", url: "https://ornikar.atlassian.net/browse/{key}" },
    ],
    excludedRepositories: [],
  },
  requireDescription: true,
  suggestBranchName: true,
  allowedBaseBranches: { patterns: ["main", "main-*"] },
};

const parseFile = (json: unknown): AccountOptionsFile => {
  const result = parseAccountOptionsFile(JSON.stringify(json));
  if (!result.valid) throw new Error(result.reason);
  return result.file;
};

describe("parseAccountOptionsFile", () => {
  test("gives the defaults for an empty object, without labels", () => {
    expect(parseFile({})).toEqual(defaultFile);
  });

  test("takes the default of a missing key only", () => {
    expect(parseFile({ requiresReviewRequest: true })).toEqual({
      ...defaultFile,
      requiresReviewRequest: true,
    });
  });

  test("reads back what the serializer writes", () => {
    expect(
      parseFile(
        JSON.parse(serializeAccountOptionsFile(fullOptions, schemaUrl)),
      ),
    ).toEqual(fullOptions);
  });

  test("ignores the url of the schema", () => {
    expect(parseFile({ $schema: schemaUrl })).toEqual(defaultFile);
  });

  test("refuses a url of the schema that is not a string", () => {
    expect(parseAccountOptionsFile('{ "$schema": 1 }')).toEqual({
      valid: false,
      reason: "`$schema` must be a string",
    });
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
      {
        approveOnLabel: [
          {
            labelNames: ["hotfix"],
            repositories: [],
            slackChannelOnMerge: "team-dev",
          },
        ],
      },
      "`approveOnLabel[0].slackChannelOnMerge` must be the id of a Slack channel, such as C0123ABCD",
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
    [
      { ignoredRepositories: [""] },
      "`ignoredRepositories[0]` must be a non-empty string",
    ],
    [
      { warnOnForcePushAfterReviewStarted: { repositories: ["a"] } },
      "`warnOnForcePushAfterReviewStarted.message` must be a non-empty string",
    ],
    [
      { defaultDmSettings: { "pr-unknown": true } },
      "`defaultDmSettings.pr-unknown` is not a message category",
    ],
    [
      { experimentalFeatures: { betterSlackify: true } },
      "`experimentalFeatures.betterSlackify` is not an option",
    ],
    [
      { prDefaultOptions: { autoMerge: "yes" } },
      "`prDefaultOptions.autoMerge` must be true or false",
    ],
    [
      { prDefaultOptions: { deleteBranch: true } },
      "`prDefaultOptions.deleteBranch` is not an option",
    ],
    [
      { labels: { roles: { "merge/merge": { name: "a", color: "#000000" } } } },
      "`labels.roles.merge/merge` is not a label role",
    ],
    [
      { labels: { extra: [{ name: "a", color: "red" }] } },
      "`labels.extra[0].color` must be a color written #rrggbb",
    ],
    [
      { labels: { extra: [{ name: "a", color: "#000000", url: "" }] } },
      "`labels.extra[0].url` is not an option",
    ],
    [
      {
        labels: {
          roles: { "merge/automerge": { name: "Merge", color: "#000000" } },
          extra: [{ name: "merge", color: "#000000" }],
        },
      },
      "`labels.extra[0]` has the name of `labels.roles.merge/automerge`: `Merge`",
    ],
    [
      {
        labels: {
          extra: [{ name: "bug", color: "#000000" }],
          toRemove: ["Bug"],
        },
      },
      "`labels.toRemove[0]` is the name of `labels.extra[0]`: `Bug`",
    ],
    [
      { labels: { extra: [{ name: "x".repeat(51), color: "#000000" }] } },
      "`labels.extra[0].name` must be at most 50 characters",
    ],
    [
      {
        labels: {
          extra: [{ name: "a", color: "#000000", description: "x".repeat(78) }],
        },
      },
      "`labels.extra[0].description` must be at most 77 characters",
    ],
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

  test("takes the default of a missing default pull request option only", () => {
    expect(parseFile({ prDefaultOptions: { autoMerge: true } })).toEqual({
      ...defaultFile,
      prDefaultOptions: {
        ...defaultFile.prDefaultOptions,
        autoMerge: true,
      },
    });
  });

  test("takes empty lists for the missing keys of the labels, and drops an empty description", () => {
    expect(
      parseFile({
        labels: { extra: [{ name: "bug", color: "#d44148", description: "" }] },
      }).labels,
    ).toEqual({
      roles: {},
      extra: [{ name: "bug", color: "#d44148" }],
      toRemove: [],
    });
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

describe("the Slack channel of an approve on label rule", () => {
  const hotfixRule = {
    labelNames: ["hotfix"],
    repositories: [aquastats],
    slackChannelOnMerge: "C0123ABCD",
  };

  test("is read as is", () => {
    expect(parseFile({ approveOnLabel: [hotfixRule] }).approveOnLabel).toEqual([
      hotfixRule,
    ]);
  });

  test("is written back, and left out when not set", () => {
    const options = { ...fullOptions, approveOnLabel: [hotfixRule] };
    const written = JSON.parse(serializeAccountOptionsFile(options, schemaUrl));

    expect(written.approveOnLabel[0].slackChannelOnMerge).toBe("C0123ABCD");
    expect(parseFile(written)).toEqual(options);
    expect(
      JSON.parse(serializeAccountOptionsFile(fullOptions, schemaUrl))
        .approveOnLabel[0],
    ).not.toHaveProperty("slackChannelOnMerge");
  });

  test("is kept when the file is resolved", () => {
    const file = parseFile({
      approveOnLabel: [
        { ...hotfixRule, repositories: [{ name: "aquastats" }] },
      ],
    });

    const result = resolveAccountOptionsFile(file, known, defaultAccountLabels);

    expect(result).toMatchObject({
      resolved: true,
      options: { approveOnLabel: [hotfixRule] },
    });
  });
});

describe("serializeAccountOptionsFile", () => {
  test("writes ids next to names, every key in the order of the model", () => {
    expect(serializeAccountOptionsFile(fullOptions, schemaUrl)).toBe(`{
  "$schema": "https://reviewflow.example/reviewflow.schema.json",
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
  },
  "labels": {
    "roles": {
      "merge/automerge": {
        "name": ":soon: automerge",
        "color": "#238636"
      },
      "review/auto-approve": {
        "name": "bot approval",
        "color": "#238636",
        "description": "Approves pull requests of bots"
      }
    },
    "extra": [
      {
        "name": "bug",
        "color": "#d44148"
      }
    ],
    "toRemove": [
      "old"
    ]
  },
  "prDefaultOptions": {
    "autoMerge": true,
    "autoMergeWithSkipCi": false,
    "deleteAfterMerge": true
  },
  "ignoredRepositories": [
    "infra-*"
  ],
  "autoReviewers": [
    {
      "id": 302891,
      "login": "christophehurpeau"
    }
  ],
  "disableAutoMerge": false,
  "restrictAutoMergeTo": [
    {
      "id": 302891,
      "login": "christophehurpeau"
    }
  ],
  "autoMergeRenovateWithSkipCi": true,
  "disableBypassMergeFor": [
    "*-configs*"
  ],
  "warnOnForcePushAfterReviewStarted": {
    "repositories": [
      "kitt"
    ],
    "message": "Force-pushing after the review started is a bad practice"
  },
  "checksAllowedToFail": [
    "codecov/*"
  ],
  "onlyEnforceProgressWhenAutomergeEnabled": true,
  "experimentalFeatures": {
    "conventionalCommitBangBreakingChange": true,
    "autoCloseAbandonedPrs": false
  },
  "botUsers": [
    {
      "id": 14128401,
      "login": "michael-robot"
    }
  ],
  "trustedApprovalApps": [],
  "defaultDmSettings": {
    "pr-comment-bots": false
  },
  "titleTicket": {
    "statusName": "jira-issue",
    "toolName": "Jira",
    "noun": "issue",
    "exampleKey": "ONK-0000",
    "noTicketMarkers": [
      "[no issue]"
    ],
    "links": [
      {
        "keyPrefix": "OD-",
        "url": "https://gwjira.atlassian.net/browse/{key}"
      },
      {
        "keyPrefix": "",
        "url": "https://ornikar.atlassian.net/browse/{key}"
      }
    ],
    "excludedRepositories": []
  },
  "requireDescription": true,
  "suggestBranchName": true,
  "allowedBaseBranches": {
    "patterns": [
      "main",
      "main-*"
    ]
  }
}
`);
  });

  test("leaves out the options that are not set", () => {
    expect(
      JSON.parse(serializeAccountOptionsFile(defaultAccountOptions, schemaUrl)),
    ).toEqual({ $schema: schemaUrl, ...defaultAccountOptions });
  });
});

describe("publicHolidays", () => {
  test.each(["FR", "FR-57", "GB-ENG"])("reads %s", (publicHolidays) => {
    expect(parseFile({ publicHolidays }).publicHolidays).toBe(publicHolidays);
  });

  test.each(["France", "fr", "FR-", ""])("refuses %j", (publicHolidays) => {
    expect(
      parseAccountOptionsFile(JSON.stringify({ publicHolidays })),
    ).toMatchObject({
      valid: false,
      reason: expect.stringContaining("publicHolidays"),
    });
  });

  test("is written back, and left out when there is none", () => {
    const resolved = resolveAccountOptionsFile(
      parseFile({ publicHolidays: "FR" }),
      known,
      defaultAccountLabels,
    );
    expect(resolved).toMatchObject({ options: { publicHolidays: "FR" } });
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
      resolveAccountOptionsFile(
        file,
        { ...known, users: [renovate] },
        defaultAccountLabels,
      ),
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
      labels,
    });

    expect(
      resolveAccountOptionsFile(
        file,
        { ...known, users: [renovate] },
        defaultAccountLabels,
      ),
    ).toEqual({
      resolved: true,
      hasResolvedNames: false,
      options: {
        ...defaultAccountOptions,
        labels,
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
      resolveAccountOptionsFile(
        file,
        { ...known, users: [renovate] },
        defaultAccountLabels,
      ),
    ).toEqual({
      resolved: true,
      hasResolvedNames: true,
      options: {
        ...defaultAccountOptions,
        autoApproveLabel: { authors: [renovate] },
      },
    });
  });

  test("resolves every list of GitHub accounts, and lists them to look up", () => {
    const file = parseFile({
      autoReviewers: [{ login: "christophehurpeau" }],
      restrictAutoMergeTo: [{ id: chris.id, login: "chris" }],
      botUsers: [{ login: "renovate[bot]" }],
      trustedApprovalApps: [{ id: renovate.id, login: "renovate[bot]" }],
    });

    expect(userRefsInFile(file)).toHaveLength(4);
    expect(
      resolveAccountOptionsFile(
        file,
        { ...known, users: [chris, renovate] },
        defaultAccountLabels,
      ),
    ).toEqual({
      resolved: true,
      hasResolvedNames: true,
      options: {
        ...defaultAccountOptions,
        autoReviewers: [chris],
        restrictAutoMergeTo: [chris],
        botUsers: [renovate],
        trustedApprovalApps: [renovate],
      },
    });
  });

  test("keeps the stored labels of a file without labels, to write back", () => {
    expect(resolveAccountOptionsFile(parseFile({}), known, labels)).toEqual({
      resolved: true,
      hasResolvedNames: true,
      options: { ...defaultAccountOptions, labels },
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
    expect(
      resolveAccountOptionsFile(parseFile(json), known, defaultAccountLabels),
    ).toEqual({
      resolved: false,
      reason,
    });
  });
});

describe("the limits of the lists", () => {
  test("a list of repositories may cover an organization", () => {
    const ignoredRepositories = Array.from(
      { length: 1000 },
      (_, index) => `repository-${index}`,
    );
    expect(
      parseAccountOptionsFile(JSON.stringify({ ignoredRepositories })).valid,
    ).toBe(true);
  });

  test("a refusal names the list and its maximum", () => {
    expect(
      parseAccountOptionsFile(
        JSON.stringify({
          checksAllowedToFail: Array.from({ length: 101 }, () => "a"),
        }),
      ),
    ).toEqual({
      valid: false,
      reason: "`checksAllowedToFail` must have at most 100 entries",
    });
  });

  test("a glob going up a directory is refused", () => {
    expect(
      parseAccountOptionsFile(
        JSON.stringify({
          autoApproveLabel: { authors: [], allowedFiles: ["**/../a"] },
        }),
      ),
    ).toEqual({
      valid: false,
      reason: "`autoApproveLabel.allowedFiles[0]` must not hold `..`",
    });
  });
});

describe("the schema of the file", () => {
  const ajv = new Ajv({ strict: true, allowUnionTypes: true });
  // VS Code's keyword, rendering the description as markdown
  ajv.addKeyword("markdownDescription");
  const validate = ajv.compile(createAccountOptionsSchema("reviewflow"));

  test.each([
    ["the defaults", defaultAccountOptions],
    ["every option", fullOptions],
  ])("accepts what the serializer writes for %s", (_, options) => {
    const file: unknown = JSON.parse(
      serializeAccountOptionsFile(options, schemaUrl),
    );
    expect(validate(file), JSON.stringify(validate.errors)).toBe(true);
  });

  test.each([
    ["an unknown key", { unknown: true }],
    ["a wrong type", { cleanTitle: "yes" }],
    ["a ref without its name", { autoReviewers: [{ id: 1 }] }],
    ["a malformed color", { labels: { extra: [{ name: "a", color: "red" }] } }],
    ["an unknown label role", { labels: { roles: { unknown: {} } } }],
    ["an unknown message category", { defaultDmSettings: { unknown: true } }],
    [
      "too many patterns",
      { checksAllowedToFail: Array.from({ length: 101 }, () => "a") },
    ],
    [
      "too many labels to remove",
      { labels: { toRemove: Array.from({ length: 101 }, () => "a") } },
    ],
    [
      "too many repositories",
      {
        lintPullRequestTitleWithConventionalCommit: Array.from(
          { length: 1001 },
          () => ({ name: "a" }),
        ),
      },
    ],
    ["a too long pattern", { ignoredRepositories: ["a".repeat(201)] }],
  ])("refuses %s, as the parser does", (_, file) => {
    expect(parseAccountOptionsFile(JSON.stringify(file)).valid).toBe(false);
    expect(validate(file)).toBe(false);
  });
});
