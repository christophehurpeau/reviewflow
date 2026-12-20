import type { AccountOptions } from "@reviewflow/modules";
import type { AccountType, MongoStores } from "./mongo.ts";

interface MigratedAccount {
  id: number;
  login: string;
  type: AccountType;
  /** completed after, by the migrations of the options added since */
  options: Pick<
    AccountOptions,
    | "approveOnLabel"
    | "autoApproveLabel"
    | "autoAssignToCreator"
    | "cleanTitle"
    | "lintPullRequestTitleWithConventionalCommit"
    | "requiresReviewRequest"
  >;
}

const aquastats = { id: 360_665_669, name: "aquastats" };
const devsTeam = { id: 9_061_546, name: "devs" };
const renovateBot = { id: 29_139_614, login: "renovate[bot]" };

const christophehurpeauOptions: MigratedAccount["options"] = {
  autoAssignToCreator: true,
  cleanTitle: true,
  lintPullRequestTitleWithConventionalCommit: true,
  requiresReviewRequest: false,
  autoApproveLabel: { authors: [renovateBot] },
};

/**
 * The options of the accounts that had them in their code config, frozen with
 * their ids already resolved: the migration resolves nothing at runtime, so it
 * cannot fall back to weaker approval checks.
 */
const migratedAccounts: readonly MigratedAccount[] = [
  {
    id: 82_395_650,
    login: "Elax-Energie",
    type: "Organization",
    options: {
      autoAssignToCreator: true,
      cleanTitle: "conventionalCommit",
      lintPullRequestTitleWithConventionalCommit: [aquastats],
      requiresReviewRequest: true,
      approveOnLabel: [
        {
          labelNames: ["risk: low"],
          repositories: [aquastats],
          commitAuthorsTeams: [devsTeam],
        },
      ],
      autoApproveLabel: { authors: [renovateBot] },
    },
  },
  {
    id: 14_105_587,
    login: "ornikar",
    type: "Organization",
    options: {
      autoAssignToCreator: true,
      cleanTitle: "conventionalCommit",
      lintPullRequestTitleWithConventionalCommit: false,
      requiresReviewRequest: true,
      autoApproveLabel: { authors: [renovateBot] },
    },
  },
  {
    id: 302_891,
    login: "christophehurpeau",
    type: "User",
    options: christophehurpeauOptions,
  },
  {
    id: 15_292_532,
    login: "liwijs",
    type: "Organization",
    options: christophehurpeauOptions,
  },
  {
    id: 64_312_233,
    login: "reviewflow",
    type: "Organization",
    options: { ...christophehurpeauOptions, requiresReviewRequest: true },
  },
];

/**
 * Stores the options the accounts above had in their code config, unless the
 * account already has a document. Every other account keeps the default
 * options, as it had the default config.
 */
export const migrateAccountOptions = async (
  mongoStores: Pick<MongoStores, "accountOptions">,
): Promise<void> => {
  for (const account of migratedAccounts) {
    const existing = await mongoStores.accountOptions.findByKey(account.id);
    if (existing) continue;
    await mongoStores.accountOptions.insertOne({
      _id: account.id,
      accountType: account.type,
      options: structuredClone(account.options) as AccountOptions,
      // nobody changed them: the account stands for its own code config
      changedBy: {
        id: account.id,
        login: account.login,
        at: new Date(),
        via: "migration",
      },
    });
  }
};
