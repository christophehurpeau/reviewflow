import type { Config } from "./types.ts";

const config: Config<"backends" | "frontends" | "ops"> = {
  ignoreRepoPattern: "(infra-.*|devenv|bigquery-dbt|salesforce)",
  autoMergeRenovateWithSkipCi: false,
  onlyEnforceProgressWhenAutomergeEnabled: true,
  warnOnForcePushAfterReviewStarted: {
    repositoryNames: [
      "shared-configs",
      "shared-apps",
      "components",
      "kitt",
      "learner-apps",
      "sherwood-webapp",
      "vitrine",
    ],
    message:
      "Force-pushing after the review started is a bad practice. See https://ornikar.atlassian.net/wiki/spaces/TECH/pages/2972090451/Commits+and+Pull+Requests#Code-Review for more information.",
  },
  checksAllowedToFail: [
    "codecov/",
    "ci/circleci: test-e2e",
    "ci/circleci: tests-e2e",
    "SonarCloud Code Analysis",
    "SCOPED-STAGING",
  ],
  disableBypassMergeFor: /(shared-|orb|-configs)/,
  prDefaultOptions: {
    autoMergeWithSkipCi: false,
    autoMerge: false,
    deleteAfterMerge: true,
  },
  parsePR: {
    title: [
      {
        regExp:
          /^(?<revert>revert: )?(?<type>build|chore|ci|docs|feat|fix|perf|refactor|style|test)(?<scope>\([/A-Za-z-]+\)?(?:(?=:\s)|(?=!:\s)))?(?<breaking>!)?(?<subject>:\s.*)$/,
        createStatusInfo: (match) => {
          if (match) {
            return null;
          }

          return {
            type: "failure",
            title: "Title does not match commitlint conventional",
            summary:
              "https://www.npmjs.com/package/@commitlint/config-conventional",
          };
        },
      },
      {
        regExp: /\s([A-Z][\dA-Z]+-(\d+)|\[no issue\])$/,
        status: "jira-issue",
        createStatusInfo: (match, prInfo, isPrFromBot) => {
          if (match) {
            const issue = match[1];
            if (issue === "[no issue]") {
              return {
                type: "success",
                title: "✓ No issue",
                summary: "",
              };
            }
            // The 'OD' JIRA Project is hosted on guidewire's JIRA
            const url = issue?.startsWith("OD-")
              ? `https://gwjira.atlassian.net/browse/${issue}`
              : `https://ornikar.atlassian.net/browse/${issue}`;
            return {
              type: "success",
              inBody: true,
              title: `✓ JIRA issue: ${issue}`,
              summary: `[${issue}](${url})`,
              url,
            };
          }

          if (isPrFromBot) {
            return {
              type: "success",
              title: "Title does not have Jira issue but PR created by bot",
              summary: "",
            };
          }

          return {
            type: "failure",
            title: "Title does not have Jira issue",
            summary: "The PR title should end with ONK-0000, or [no issue]",
          };
        },
      },
    ],
    body: [
      {
        bot: false,
        regExp: /^(.*)$/s,
        createStatusInfo: (match) => {
          const description = match?.[1];
          if (!description?.trim()) {
            return {
              type: "failure",
              title: "Body is empty",
              summary: "The PR body should not be empty",
            };
          }
          const descriptionStripTitlesAndComments = description
            .replace(/^[ \t]*#+(?:[ \t].*)?$/gm, "")
            .replace(/<!--.*?-->|<!--[\s\S]*$/gs, "");

          if (!descriptionStripTitlesAndComments.trim()) {
            return {
              type: "failure",
              title: "Body has no meaningful content",
              summary:
                "The PR body should not contains only titles and comments",
            };
          }
          return null;
        },
      },
    ],
    head: [
      {
        bot: false,
        regExp:
          // oxlint-disable-next-line regexp/optimal-quantifier-concatenation
          /^(?<revert>revert-\d+-)?(?<type>build|chore|ci|docs|feat|fix|perf|refactor|style|test)(?<scope>\/[a-z-]+)?\/(?<breaking>!)?(?<subject>.*)(?:-(?<jiraIssue>[A-Z][\dA-Z]+-(\d+)))?$/,
        status: "branch-name",
        createStatusInfo: (match, { title }) => {
          const idealBranchName = title
            .replace(/\s*\[no issue\]$/, "")
            .replace(/\s*(?:\(|\):|:)\s*/g, "/")
            .replace(/[\s,_-]+/g, "-");

          if (!match) {
            return {
              type: "success",
              title: `⚠️ Suggested branch name: "${idealBranchName}"`,
              summary: "",
            };
          }

          if (match[0] === idealBranchName) {
            return {
              type: "success",
              title: "✓ The branch name matches PR title",
              summary: "",
            };
          }

          return {
            type: "success",
            title: "✓ The branch name is valid",
            summary: "",
          };
        },
      },
    ],
    base: [
      {
        regExp: /^(master|main|develop)(-|$)/,
        createStatusInfo: (match) => {
          if (match) {
            return null;
          }

          return {
            type: "failure",
            title: "PR to branches other than main is not recommended",
            summary: "",
            url: "https://ornikar.atlassian.net/wiki/spaces/TECH/pages/2221900272/Should+I+make+a+feature-branch+or+not",
          };
        },
      },
    ],
  },

  botUsers: ["michael-robot"],

  teams: {
    ops: {
      githubTeamName: "ops",
    },

    backends: {
      githubTeamName: "backend",
    },

    frontends: {
      githubTeamName: "frontend",
    },
  },
};

export default config;
