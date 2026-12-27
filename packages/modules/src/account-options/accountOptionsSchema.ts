import {
  defaultDmSettings,
  messageCategories,
} from "../dm/defaultDmSettings.ts";
import {
  LABEL_DEFINITION_DESCRIPTION_MAX_LENGTH,
  LABEL_NAME_MAX_LENGTH,
  labelRoles,
} from "./AccountLabels.ts";
import {
  defaultAccountOptions,
  publicHolidaysPattern,
  slackChannelIdPattern,
} from "./AccountOptions.ts";
import type { OptionDoc } from "./accountOptionsDocs.ts";
import { createAccountOptionsDocs } from "./accountOptionsDocs.ts";
import {
  MAX_LIST_ENTRIES,
  MAX_PATTERN_LENGTH,
  MAX_REPOSITORY_LIST_ENTRIES,
} from "./accountOptionsLimits.ts";

/** served by the webapp, at the root of its url */
export const ACCOUNT_OPTIONS_SCHEMA_PATH = "/reviewflow.schema.json";

export const ACCOUNT_OPTIONS_DOCS_URL =
  "https://github.com/christophehurpeau/reviewflow/blob/main/docs/account-options.md";

/** the draft-07 subset this schema uses */
export interface JsonSchema {
  $schema?: string;
  $id?: string;
  $ref?: string;
  title?: string;
  description?: string;
  markdownDescription?: string;
  type?: "array" | "boolean" | "integer" | "object" | "string";
  enum?: readonly (boolean | string)[];
  oneOf?: JsonSchema[];
  allOf?: JsonSchema[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean;
  items?: JsonSchema;
  minItems?: number;
  maxItems?: number;
  minimum?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  default?: unknown;
  definitions?: Record<string, JsonSchema>;
}

const documented = (
  { title, description, inFile }: OptionDoc,
  schema: JsonSchema,
): JsonSchema => {
  const fullDescription = inFile ? `${description} ${inFile}` : description;
  return {
    title,
    description: fullDescription,
    markdownDescription: fullDescription,
    ...schema,
  };
};

const described = (description: string, schema: JsonSchema): JsonSchema => ({
  description,
  markdownDescription: description,
  ...schema,
});

const ref = (name: string): JsonSchema => ({ $ref: `#/definitions/${name}` });

/** keywords beside a `$ref` are ignored in draft-07: `allOf` keeps them */
const documentedRef = (doc: OptionDoc, name: string): JsonSchema =>
  documented(doc, { allOf: [ref(name)] });

const nonEmptyString: JsonSchema = { type: "string", pattern: "\\S" };

const pattern: JsonSchema = {
  ...nonEmptyString,
  maxLength: MAX_PATTERN_LENGTH,
};

const listOf = (
  items: JsonSchema,
  maxItems: number = MAX_LIST_ENTRIES,
): JsonSchema => ({ type: "array", items, maxItems });

const repositoryRefs = listOf(
  ref("repositoryRef"),
  MAX_REPOSITORY_LIST_ENTRIES,
);

const closedObject = (
  properties: Record<string, JsonSchema>,
  required: string[] = [],
): JsonSchema => ({
  type: "object",
  properties,
  ...(required.length > 0 && { required }),
  additionalProperties: false,
});

const booleanOption = (doc: OptionDoc, defaultValue: boolean): JsonSchema =>
  documented(doc, { type: "boolean", default: defaultValue });

/**
 * The schema of `reviewflow.json`, written for editors and for readers who do
 * not know reviewflow: every option carries its documentation. The parser
 * stays the authority: a file this schema accepts can still be refused, for an
 * entry naming nothing of the account.
 */
export const createAccountOptionsSchema = (
  reviewflowName: string,
): JsonSchema => {
  const docs = createAccountOptionsDocs(reviewflowName);
  const options = docs.options;

  return {
    $schema: "http://json-schema.org/draft-07/schema#",
    title: `${reviewflowName} options`,
    description: `The options of a GitHub account in ${reviewflowName}, the bot that drives pull requests from opening to merging. Saving the options in the webapp commits this file; a push of an owner to the default branch applies it. A missing option takes its default. Documentation: ${ACCOUNT_OPTIONS_DOCS_URL}`,
    type: "object",
    additionalProperties: false,
    definitions: {
      repositoryRef: described(
        docs.refs.repository,
        closedObject(
          { id: { type: "integer", minimum: 1 }, name: nonEmptyString },
          ["name"],
        ),
      ),
      teamRef: described(
        docs.refs.team,
        closedObject(
          { id: { type: "integer", minimum: 1 }, name: nonEmptyString },
          ["name"],
        ),
      ),
      userRef: described(
        docs.refs.user,
        closedObject(
          { id: { type: "integer", minimum: 1 }, login: nonEmptyString },
          ["login"],
        ),
      ),
      namePatterns: described(docs.namePattern, listOf(pattern)),
      repositoryNamePatterns: described(
        docs.namePattern,
        listOf(pattern, MAX_REPOSITORY_LIST_ENTRIES),
      ),
      labelDefinition: closedObject(
        {
          name: documented(docs.labelDefinition.name, {
            type: "string",
            maxLength: LABEL_NAME_MAX_LENGTH,
            pattern: "^\\S(.*\\S)?$",
          }),
          color: documented(docs.labelDefinition.color, {
            type: "string",
            pattern: "^#[0-9a-fA-F]{6}$",
          }),
          description: documented(docs.labelDefinition.description, {
            type: "string",
            maxLength: LABEL_DEFINITION_DESCRIPTION_MAX_LENGTH,
          }),
        },
        ["name", "color"],
      ),
    },
    properties: {
      $schema: described("The url of this schema.", { type: "string" }),
      autoAssignToCreator: booleanOption(
        options.autoAssignToCreator,
        defaultAccountOptions.autoAssignToCreator,
      ),
      cleanTitle: documented(options.cleanTitle, {
        enum: [true, false, "conventionalCommit"],
        default: defaultAccountOptions.cleanTitle,
      }),
      lintPullRequestTitleWithConventionalCommit: documented(
        options.lintPullRequestTitleWithConventionalCommit,
        {
          oneOf: [{ type: "boolean" }, repositoryRefs],
          default:
            defaultAccountOptions.lintPullRequestTitleWithConventionalCommit,
        },
      ),
      requiresReviewRequest: booleanOption(
        options.requiresReviewRequest,
        defaultAccountOptions.requiresReviewRequest,
      ),
      approveOnLabel: documented(options.approveOnLabel, {
        type: "array",
        maxItems: MAX_LIST_ENTRIES,
        items: closedObject(
          {
            labelNames: documented(
              docs.approveOnLabel.labelNames,
              listOf(nonEmptyString),
            ),
            repositories: documented(
              docs.approveOnLabel.repositories,
              repositoryRefs,
            ),
            commitAuthorsTeams: documented(
              docs.approveOnLabel.commitAuthorsTeams,
              listOf(ref("teamRef")),
            ),
            slackChannelOnMerge: documented(
              docs.approveOnLabel.slackChannelOnMerge,
              { type: "string", pattern: slackChannelIdPattern },
            ),
          },
          ["labelNames", "repositories"],
        ),
      }),
      autoApproveLabel: documented(
        options.autoApproveLabel,
        closedObject(
          {
            authors: documented(
              docs.autoApproveLabel.authors,
              listOf(ref("userRef")),
            ),
            allowedFiles: documented(
              docs.autoApproveLabel.allowedFiles,
              listOf(pattern),
            ),
          },
          ["authors"],
        ),
      ),
      labels: documented(
        options.labels,
        closedObject({
          roles: documented(
            docs.labels.roles,
            closedObject(
              Object.fromEntries(
                labelRoles.map((role) => [
                  role,
                  documentedRef(docs.labelRoles[role], "labelDefinition"),
                ]),
              ),
            ),
          ),
          extra: documented(docs.labels.extra, listOf(ref("labelDefinition"))),
          toRemove: documented(docs.labels.toRemove, listOf(nonEmptyString)),
        }),
      ),
      prDefaultOptions: documented(
        options.prDefaultOptions,
        closedObject({
          autoMerge: booleanOption(
            docs.prDefaultOptions.autoMerge,
            defaultAccountOptions.prDefaultOptions.autoMerge,
          ),
          autoMergeWithSkipCi: booleanOption(
            docs.prDefaultOptions.autoMergeWithSkipCi,
            defaultAccountOptions.prDefaultOptions.autoMergeWithSkipCi,
          ),
          deleteAfterMerge: booleanOption(
            docs.prDefaultOptions.deleteAfterMerge,
            defaultAccountOptions.prDefaultOptions.deleteAfterMerge,
          ),
        }),
      ),
      ignoredRepositories: {
        ...documentedRef(options.ignoredRepositories, "repositoryNamePatterns"),
        default: [],
      },
      autoReviewers: documented(options.autoReviewers, {
        ...listOf(ref("userRef")),
        default: [],
      }),
      disableAutoMerge: booleanOption(
        options.disableAutoMerge,
        defaultAccountOptions.disableAutoMerge,
      ),
      restrictAutoMergeTo: documented(
        options.restrictAutoMergeTo,
        listOf(ref("userRef")),
      ),
      autoMergeRenovateWithSkipCi: booleanOption(
        options.autoMergeRenovateWithSkipCi,
        defaultAccountOptions.autoMergeRenovateWithSkipCi,
      ),
      disableBypassMergeFor: {
        ...documentedRef(
          options.disableBypassMergeFor,
          "repositoryNamePatterns",
        ),
        default: [],
      },
      warnOnForcePushAfterReviewStarted: documented(
        options.warnOnForcePushAfterReviewStarted,
        closedObject(
          {
            message: documented(
              docs.warnOnForcePushAfterReviewStarted.message,
              nonEmptyString,
            ),
            repositories: documentedRef(
              docs.warnOnForcePushAfterReviewStarted.repositories,
              "repositoryNamePatterns",
            ),
          },
          ["message"],
        ),
      ),
      checksAllowedToFail: {
        ...documentedRef(options.checksAllowedToFail, "namePatterns"),
        default: [],
      },
      onlyEnforceProgressWhenAutomergeEnabled: booleanOption(
        options.onlyEnforceProgressWhenAutomergeEnabled,
        defaultAccountOptions.onlyEnforceProgressWhenAutomergeEnabled,
      ),
      experimentalFeatures: documented(
        options.experimentalFeatures,
        closedObject({
          conventionalCommitBangBreakingChange: booleanOption(
            docs.experimentalFeatures.conventionalCommitBangBreakingChange,
            defaultAccountOptions.experimentalFeatures
              .conventionalCommitBangBreakingChange,
          ),
          autoCloseAbandonedPrs: booleanOption(
            docs.experimentalFeatures.autoCloseAbandonedPrs,
            defaultAccountOptions.experimentalFeatures.autoCloseAbandonedPrs,
          ),
        }),
      ),
      botUsers: documented(options.botUsers, {
        ...listOf(ref("userRef")),
        default: [],
      }),
      trustedApprovalApps: documented(options.trustedApprovalApps, {
        ...listOf(ref("userRef")),
        default: [],
      }),
      defaultDmSettings: documented(
        options.defaultDmSettings,
        closedObject(
          Object.fromEntries(
            messageCategories.map((category) => [
              category,
              described(docs.messageCategories[category], {
                type: "boolean",
                default: defaultDmSettings[category],
              }),
            ]),
          ),
        ),
      ),
      titleTicket: documented(
        options.titleTicket,
        closedObject(
          {
            statusName: documented(docs.titleTicket.statusName, nonEmptyString),
            toolName: documented(docs.titleTicket.toolName, nonEmptyString),
            noun: documented(docs.titleTicket.noun, nonEmptyString),
            exampleKey: documented(docs.titleTicket.exampleKey, nonEmptyString),
            noTicketMarkers: documented(
              docs.titleTicket.noTicketMarkers,
              listOf(pattern),
            ),
            links: documented(docs.titleTicket.links, {
              type: "array",
              maxItems: MAX_LIST_ENTRIES,
              items: closedObject(
                {
                  keyPrefix: documented(docs.ticketLink.keyPrefix, {
                    type: "string",
                  }),
                  url: documented(docs.ticketLink.url, nonEmptyString),
                },
                ["keyPrefix", "url"],
              ),
            }),
            excludedRepositories: documentedRef(
              docs.titleTicket.excludedRepositories,
              "repositoryNamePatterns",
            ),
          },
          ["statusName", "toolName", "noun", "exampleKey"],
        ),
      ),
      requireDescription: booleanOption(
        options.requireDescription,
        defaultAccountOptions.requireDescription,
      ),
      suggestBranchName: booleanOption(
        options.suggestBranchName,
        defaultAccountOptions.suggestBranchName,
      ),
      allowedBaseBranches: documented(
        options.allowedBaseBranches,
        closedObject(
          {
            patterns: documentedRef(
              docs.allowedBaseBranches.patterns,
              "namePatterns",
            ),
            helpUrl: documented(
              docs.allowedBaseBranches.helpUrl,
              nonEmptyString,
            ),
          },
          ["patterns"],
        ),
      ),
      publicHolidays: documented(options.publicHolidays, {
        type: "string",
        pattern: publicHolidaysPattern,
      }),
    },
  };
};
