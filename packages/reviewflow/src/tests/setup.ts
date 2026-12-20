import type { AccountOptions } from "@reviewflow/modules";
import nock from "nock";
import { Probot, ProbotOctokit } from "probot";
import repoLabels from "../__fixtures__/labels.json";
import { createEmptyReviews } from "../events/pr-handlers/utils/groupReviewsWithState.ts";
import initApp from "../initApp.ts";

export { default as nock } from "nock";

process.env.REVIEWFLOW_NAME = "reviewflow-dev";
const APP_ID = 1;
/** the installation the fixtures' events come from */
export const fixturesInstallationId = 621_300;

nock.disableNetConnect();

/** what every stored pull request has, for mocks of the `prs` store */
export const storedPrIdentity = {
  account: { id: 64_312_233, login: "reviewflow", type: "Organization" },
  repo: { id: 167_861_157, name: "reviewflow-test" },
  pr: { number: 30 },
};

/** the options the fixtures' owner, `reviewflow`, was migrated with */
export const fixturesAccountOptions: AccountOptions = {
  autoAssignToCreator: true,
  cleanTitle: true,
  lintPullRequestTitleWithConventionalCommit: true,
  requiresReviewRequest: true,
  autoApproveLabel: { authors: [{ id: 29_139_614, login: "renovate[bot]" }] },
};

export const initializeProbotApp = async (
  {
    orgs,
    orgMembers,
    users,
    prs,
    labels,
    repositories,
    installationsEvents,
    slackSentMessages,
    orgTeams,
    userDmSettings,
    accountOptions,
    repositoryImports,
  }: Partial<any> = {},
  appContextOverrides: Partial<any> = {},
): Promise<Probot> => {
  const probot = new Probot({
    appId: APP_ID,
    privateKey: "test",
    githubToken: "test",
    // Disable throttling & retrying requests for easier testing
    Octokit: ProbotOctokit.defaults({
      retry: { enabled: false },
      throttle: { enabled: false },
    }),
  });
  const mockStores = {
    orgs: {
      // the login of the fixtures' owner: another one reads as a rename
      findByKey: () =>
        Promise.resolve({
          _id: 1,
          login: "reviewflow",
          installationId: fixturesInstallationId,
        }),
      findOne: () => Promise.resolve(undefined),
      partialUpdateByKey: () => Promise.resolve(),
      ...orgs,
    },
    repositories: {
      findByKey: () =>
        Promise.resolve({
          _id: 167_861_157,
          account: {
            id: 64_312_233,
            login: "reviewflow",
            type: "Organization",
          },
          fullName: "reviewflow/reviewflow-test",
          settings: {
            allowAutoMerge: true,
            allowMergeCommit: true,
            allowRebaseMerge: true,
            allowSquashMerge: true,
            defaultBranch: "main",
            defaultBranchProtectionRules: {
              requiresStatusChecks: true,
            },
            deleteBranchOnMerge: true,
            lastUpdated: new Date(2099, 0, 1),
          },
        }),
      findAll: () => Promise.resolve([]),
      deleteByKey: () => Promise.resolve(),
      deleteMany: () => Promise.resolve(),
      ...repositories,
    },
    orgMembers: {
      findAll: () => Promise.resolve([]),
      findOne: () => Promise.resolve(undefined),
      ...orgMembers,
    },
    users: {
      findByKey: () =>
        Promise.resolve({ _id: 1, installationId: fixturesInstallationId }),
      findOne: () => Promise.resolve(undefined),
      partialUpdateByKey: () => Promise.resolve(),
      ...users,
    },
    prs: {
      findOne: () =>
        Promise.resolve({
          ...storedPrIdentity,
          commentId: 1,
          reviews: createEmptyReviews(),
          assignees: [],
          unresolvedThreads: [],
        }),
      partialUpdateOne: () => Promise.resolve(),
      partialUpdateByKey: () => Promise.resolve(),
      partialUpdateMany: () => Promise.resolve(),
      deleteMany: () => Promise.resolve(),
      count: () => Promise.resolve(0),
      ...prs,
    },
    labels: {
      findAll: () => Promise.resolve([]),
      upsertOne: () => Promise.resolve(),
      deleteMany: () => Promise.resolve(),
      partialUpdateMany: () => Promise.resolve(),
      ...labels,
    },
    installationsEvents: {
      insertOne: () => Promise.resolve(),
      ...installationsEvents,
    },
    slackSentMessages: {
      findOne: () => Promise.resolve(undefined),
      findAll: () => Promise.resolve([]),
      insertOne: () => Promise.resolve(),
      deleteOne: () => Promise.resolve(),
      ...slackSentMessages,
    },
    orgTeams: {
      upsertOne: () => Promise.resolve(),
      deleteMany: () => Promise.resolve(),
      ...orgTeams,
    },
    userDmSettings: {
      partialUpdateMany: () => Promise.resolve(),
      ...userDmSettings,
    },
    accountOptions: {
      findByKey: (id: number) =>
        Promise.resolve({
          _id: id,
          accountType: "Organization",
          options: fixturesAccountOptions,
        }),
      findAll: () => Promise.resolve([]),
      ...accountOptions,
    },
    repositoryImports: {
      deleteMany: () => Promise.resolve(),
      ...repositoryImports,
    },
  };

  await probot.load((app) => {
    initApp(app, { mongoStores: mockStores, ...appContextOverrides } as any);
  });

  return probot;
};

export const mockAccessToken = (): void => {
  nock.disableNetConnect();
  nock("https://api.github.com")
    .post(`/app/installations/${APP_ID}/access_tokens`)
    .reply(200, { token: "test" });
};

export const mockLabels = (): void => {
  nock("https://api.github.com")
    .get("/repos/reviewflow/reviewflow-test/labels")
    .query(true)
    .reply(200, repoLabels);
};
