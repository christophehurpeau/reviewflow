import type {
  AccountLabels,
  AccountOptions,
  AccountOptionsRepositorySyncSummary,
  AccountOptionsSummary,
  PublicHolidaysCountry,
  TeamRef,
} from "@reviewflow/modules";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { AccountRepository } from "./accountRepository.ts";

export const accountRepositories: AccountRepository[] = [
  { id: 1, name: "api", archived: false },
  { id: 2, name: "webapp", archived: false },
  { id: 3, name: "reviewflow-config", archived: false },
  { id: 4, name: "legacy-api", archived: true },
];

export const orgTeams: TeamRef[] = [
  { id: 11, name: "devs" },
  { id: 12, name: "ops" },
];

export const allOrgLabels: AccountLabels = {
  roles: {
    "review/auto-approve": {
      name: ":white_check_mark: bot approval",
      color: "#238636",
      description: "Approves the pull requests of bots",
    },
    "checks/failed": { name: ":green_heart: checks/fail", color: "#da3633" },
    "merge/automerge": { name: ":soon: automerge", color: "#238636" },
    "merge/skip-ci": {
      name: ":vertical_traffic_light: skip-ci",
      color: "#a5d6ff",
    },
    "breaking-changes": {
      name: ":warning: Breaking Changes",
      color: "#9e6a03",
    },
  },
  extra: [
    { name: "bug", color: "#d44148", description: "Something isn't working" },
    { name: "documentation", color: "#d6baf9" },
  ],
  toRemove: [":green_heart: checks/in-progress", "wontfix"],
};

export const allOrgOptions: AccountOptions = {
  ...defaultAccountOptions,
  autoAssignToCreator: true,
  cleanTitle: "conventionalCommit",
  lintPullRequestTitleWithConventionalCommit: [{ id: 1, name: "api" }],
  requiresReviewRequest: true,
  approveOnLabel: [
    {
      labelNames: ["risk: low"],
      repositories: [
        { id: 1, name: "api" },
        { id: 2, name: "webapp" },
      ],
      commitAuthorsTeams: [{ id: 11, name: "devs" }],
      slackChannelOnMerge: "C0123ABCD",
    },
    {
      labelNames: ["risk: low", "infra"],
      repositories: [{ id: 3, name: "reviewflow-config" }],
      commitAuthorsTeams: [{ id: 12, name: "ops" }],
    },
  ],
  autoApproveLabel: {
    authors: [{ id: 29_139_614, login: "renovate[bot]" }],
    allowedFiles: ["**/package.json", "pnpm-lock.yaml"],
  },
  labels: allOrgLabels,
  prDefaultOptions: {
    autoMerge: false,
    autoMergeWithSkipCi: true,
    deleteAfterMerge: false,
  },
  ignoredRepositories: ["infra-*", "devenv"],
  autoReviewers: [{ id: 302_891, login: "christophehurpeau" }],
  disableAutoMerge: false,
  restrictAutoMergeTo: [{ id: 302_891, login: "christophehurpeau" }],
  autoMergeRenovateWithSkipCi: true,
  disableBypassMergeFor: ["*-configs*"],
  warnOnForcePushAfterReviewStarted: {
    repositories: ["api", "webapp"],
    message: "Force-pushing after the review started is a bad practice",
  },
  checksAllowedToFail: ["codecov/*", "SonarCloud Code Analysis"],
  onlyEnforceProgressWhenAutomergeEnabled: true,
  experimentalFeatures: {
    conventionalCommitBangBreakingChange: true,
    autoCloseAbandonedPrs: false,
  },
  botUsers: [{ id: 14_128_401, login: "michael-robot" }],
  trustedApprovalApps: [{ id: 1, login: "my-app[bot]" }],
  defaultDmSettings: { "pr-comment-bots": false },
  titleTicket: {
    statusName: "jira-issue",
    toolName: "Jira",
    noun: "issue",
    exampleKey: "ONK-0000",
    noTicketMarkers: ["[no issue]"],
    links: [
      { keyPrefix: "OD-", url: "https://gwjira.atlassian.net/browse/{key}" },
      { keyPrefix: "", url: "https://example.atlassian.net/browse/{key}" },
    ],
    excludedRepositories: ["sandbox-*"],
  },
  requireDescription: true,
  suggestBranchName: true,
  allowedBaseBranches: {
    patterns: ["main", "main-*"],
    helpUrl: "https://example.com/target-main",
  },
  publicHolidays: "FR-57",
};

export const publicHolidaysCountries: PublicHolidaysCountry[] = [
  { code: "BE", name: "Belgium", regions: [] },
  {
    code: "FR",
    name: "France",
    regions: [{ code: "57", name: "Département Moselle" }],
  },
];

const changedAt = new Date("2026-12-14T09:30:00Z");

export const defaultsSummary: AccountOptionsSummary = {
  _id: 100,
  accountType: "Organization",
  options: { ...defaultAccountOptions },
  viewerCanEdit: true,
};

export const allOptionsSummary: AccountOptionsSummary = {
  _id: 100,
  accountType: "Organization",
  options: allOrgOptions,
  changedBy: { login: "octocat", at: changedAt, via: "webapp" },
  viewerCanEdit: true,
};

export const activeSync: AccountOptionsRepositorySyncSummary = {
  repository: { id: 3, name: "reviewflow-config" },
  commitSha: "4f2a9c1e0b7d3a5f6e8c9d0a1b2c3d4e5f6a7b8c",
  syncedAt: new Date("2026-12-14T10:02:00Z"),
  pending: false,
};

export const divergedSync: AccountOptionsRepositorySyncSummary = {
  ...activeSync,
  divergence: {
    reason: "pushed by ada, who is not an owner of the account",
    at: new Date("2026-12-14T15:12:00Z"),
    commitSha: "9b8c7d6e5f4a3b2c1d0e9f8a7b6c5d4e3f2a1b0c",
  },
};
