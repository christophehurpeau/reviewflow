import type { AccountOptions } from "@reviewflow/modules";
import { defaultAccountOptions } from "@reviewflow/modules";
import type { AccountOptionsDocument, MongoStores } from "./mongo.ts";

type PrLintOptions = Pick<
  AccountOptions,
  | "allowedBaseBranches"
  | "requireDescription"
  | "suggestBranchName"
  | "titleTicket"
>;

const defaults: PrLintOptions = {
  requireDescription: defaultAccountOptions.requireDescription,
  suggestBranchName: defaultAccountOptions.suggestBranchName,
};

const elaxEnergieId = 82_395_650;
const ornikarId = 14_105_587;

/**
 * The `parsePR` rules of the code configs, frozen as the options that apply
 * them. Every other account had none.
 */
const migratedOptions: ReadonlyMap<number, PrLintOptions> = new Map([
  [
    elaxEnergieId,
    {
      ...defaults,
      titleTicket: {
        statusName: "notion-ticket",
        toolName: "Notion",
        noun: "ticket",
        exampleKey: "GEN-0000",
        noTicketMarkers: ["[no ticket]", "[no issue]"],
        links: [
          { keyPrefix: "", url: "https://www.notion.so/elaxenergie/{key}" },
        ],
        // the code config also listed cowork-plugins, which its rules never
        // excluded: only elax-dagster passed without a ticket
        excludedRepositories: ["elax-dagster"],
      },
    },
  ],
  [
    ornikarId,
    {
      titleTicket: {
        statusName: "jira-issue",
        toolName: "Jira",
        noun: "issue",
        exampleKey: "ONK-0000",
        noTicketMarkers: ["[no issue]"],
        links: [
          {
            keyPrefix: "OD-",
            url: "https://gwjira.atlassian.net/browse/{key}",
          },
          { keyPrefix: "", url: "https://ornikar.atlassian.net/browse/{key}" },
        ],
        excludedRepositories: [],
      },
      requireDescription: true,
      suggestBranchName: true,
      // was the regular expression `^(master|main|develop)(-|$)`
      allowedBaseBranches: {
        patterns: [
          "master",
          "master-*",
          "main",
          "main-*",
          "develop",
          "develop-*",
        ],
        helpUrl:
          "https://ornikar.atlassian.net/wiki/spaces/TECH/pages/2221900272/Should+I+make+a+feature-branch+or+not",
      },
    },
  ],
]);

type OptionsPath = "options" | "repositorySync.pending.options";

/** `requireDescription` is required: its absence tells options not migrated yet */
const isMigrated = (options: unknown): boolean =>
  (options as { requireDescription?: unknown } | undefined)
    ?.requireDescription !== undefined;

/**
 * ornikar's code config linted titles with conventional commit in its rules,
 * and its options turned the lint off: it moves to the option, unless an owner
 * changed the options since they were migrated.
 */
const lintTitleUpdate = (
  path: OptionsPath,
  document: AccountOptionsDocument,
  options: AccountOptions,
): Record<string, unknown> =>
  document._id === ornikarId &&
  document.changedBy.via === "migration" &&
  options.lintPullRequestTitleWithConventionalCommit === false
    ? { [`${path}.lintPullRequestTitleWithConventionalCommit`]: true }
    : {};

const toSetOf = (
  path: OptionsPath,
  document: AccountOptionsDocument,
  options: AccountOptions,
): Record<string, unknown> => ({
  ...Object.fromEntries(
    Object.entries(
      structuredClone(migratedOptions.get(document._id) ?? defaults),
    ).map(([key, value]) => [`${path}.${key}`, value]),
  ),
  ...lintTitleUpdate(path, document, options),
});

const findUpdates = (
  document: AccountOptionsDocument,
): Record<string, unknown> => {
  const pendingOptions = document.repositorySync?.pending?.options;
  return {
    ...(isMigrated(document.options)
      ? {}
      : toSetOf("options", document, document.options)),
    ...(pendingOptions && !isMigrated(pendingOptions)
      ? toSetOf("repositorySync.pending.options", document, pendingOptions)
      : {}),
  };
};

/**
 * Gives the stored options, and the options pending a commit, the pull
 * request rules the account had in its code config. Idempotent.
 */
export const migratePrLintOptions = async (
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
