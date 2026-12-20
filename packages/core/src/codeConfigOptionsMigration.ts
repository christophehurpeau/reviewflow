import type { AccountOptions } from "@reviewflow/modules";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { AccountOptionsDocument, MongoStores } from "./mongo.ts";

type CodeConfigOptions = Pick<
  AccountOptions,
  | "autoMergeRenovateWithSkipCi"
  | "autoReviewers"
  | "botUsers"
  | "checksAllowedToFail"
  | "defaultDmSettings"
  | "disableAutoMerge"
  | "disableBypassMergeFor"
  | "experimentalFeatures"
  | "ignoredRepositories"
  | "onlyEnforceProgressWhenAutomergeEnabled"
  | "restrictAutoMergeTo"
  | "trustedApprovalApps"
  | "warnOnForcePushAfterReviewStarted"
>;

const defaults: CodeConfigOptions = {
  ignoredRepositories: defaultAccountOptions.ignoredRepositories,
  autoReviewers: defaultAccountOptions.autoReviewers,
  disableAutoMerge: defaultAccountOptions.disableAutoMerge,
  autoMergeRenovateWithSkipCi:
    defaultAccountOptions.autoMergeRenovateWithSkipCi,
  disableBypassMergeFor: defaultAccountOptions.disableBypassMergeFor,
  checksAllowedToFail: defaultAccountOptions.checksAllowedToFail,
  onlyEnforceProgressWhenAutomergeEnabled:
    defaultAccountOptions.onlyEnforceProgressWhenAutomergeEnabled,
  experimentalFeatures: defaultAccountOptions.experimentalFeatures,
  botUsers: defaultAccountOptions.botUsers,
  trustedApprovalApps: defaultAccountOptions.trustedApprovalApps,
  defaultDmSettings: defaultAccountOptions.defaultDmSettings,
};

const christophehurpeau = { id: 302_891, login: "christophehurpeau" };

const christophehurpeauOptions: CodeConfigOptions = {
  ...defaults,
  autoReviewers: [christophehurpeau],
  restrictAutoMergeTo: [christophehurpeau],
  experimentalFeatures: {
    conventionalCommitBangBreakingChange: true,
    autoCloseAbandonedPrs: true,
  },
};

/**
 * What the accounts below had in their code config, frozen: patterns
 * replaced the regular expressions, matching the same names, and accounts are
 * stored by id. Every other account had the default config.
 */
const migratedOptions: ReadonlyMap<number, CodeConfigOptions> = new Map([
  [302_891, christophehurpeauOptions],
  [15_292_532, christophehurpeauOptions],
  [
    64_312_233,
    {
      ...christophehurpeauOptions,
      warnOnForcePushAfterReviewStarted: {
        message: "Force-pushing after the review started is a bad practice",
      },
    },
  ],
  [
    14_105_587,
    {
      ...defaults,
      // was the regular expression `^(infra-.*|devenv|bigquery-dbt|salesforce)$`
      ignoredRepositories: ["infra-*", "devenv", "bigquery-dbt", "salesforce"],
      onlyEnforceProgressWhenAutomergeEnabled: true,
      warnOnForcePushAfterReviewStarted: {
        repositories: [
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
      // `codecov/` matched the names starting with it
      checksAllowedToFail: [
        "codecov/*",
        "ci/circleci: test-e2e",
        "ci/circleci: tests-e2e",
        "SonarCloud Code Analysis",
        "SCOPED-STAGING",
      ],
      // was the regular expression `(shared-|orb|-configs)`, anywhere in the name
      disableBypassMergeFor: ["*shared-*", "*orb*", "*-configs*"],
      botUsers: [{ id: 14_128_401, login: "michael-robot" }],
    },
  ],
]);

type OptionsPath = "options" | "repositorySync.pending.options";

/** `ignoredRepositories` is required: its absence tells options not migrated yet */
const isMigrated = (options: unknown): boolean =>
  (options as { ignoredRepositories?: unknown } | undefined)
    ?.ignoredRepositories !== undefined;

const toSetOf = (
  path: OptionsPath,
  options: CodeConfigOptions,
): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(structuredClone(options)).map(([key, value]) => [
      `${path}.${key}`,
      value,
    ]),
  );

const findUpdates = (
  document: AccountOptionsDocument,
): Record<string, unknown> => {
  const options = migratedOptions.get(document._id) ?? defaults;
  const pendingOptions = document.repositorySync?.pending?.options;
  return {
    ...(isMigrated(document.options) ? {} : toSetOf("options", options)),
    ...(pendingOptions && !isMigrated(pendingOptions)
      ? toSetOf("repositorySync.pending.options", options)
      : {}),
  };
};

/**
 * Gives the stored options, and the options pending a commit, the options
 * the account had in its code config. Idempotent: options migrated already
 * are kept.
 */
export const migrateCodeConfigOptions = async (
  mongoStores: Pick<MongoStores, "accountOptions">,
): Promise<void> => {
  const documents = await mongoStores.accountOptions.findAll({});
  for (const document of documents) {
    const updates = findUpdates(document);
    if (Object.keys(updates).length === 0) continue;
    await mongoStores.accountOptions.partialUpdateByKey(document._id, {
      // the dotted paths of `toSetOf`, whose values the option types check
      $set: updates as Partial<AccountOptionsDocument>,
    });
  }
};
