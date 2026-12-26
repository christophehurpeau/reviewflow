import type {
  AccountLabels,
  AccountOptions,
  AccountOptionsChangedBySummary,
  AccountOptionsInput,
  AccountOptionsSummary,
  ApproveOnLabel,
  MessageCategory,
  PublicHolidaysCountry,
  RepositoryRef,
  TeamRef,
} from "@reviewflow/modules";
import {
  defaultAllowedFilesDescription,
  labelRoles,
} from "@reviewflow/modules";
import {
  FormEditableSection,
  FormValidationError,
  SectionTitle,
  Text,
  View,
  WarningMessage,
} from "alouette";
import type { ReactNode } from "react";
import type { Control } from "react-hook-form";
import { LabelPill } from "#/components/label-pill.tsx";
import { SettingsSection } from "#/components/settings-section.tsx";
import { dmMessageLabels } from "#/dm/dmMessageLabels.ts";
import { errorToMessage } from "#/errorToMessage.ts";
import {
  ApproveOnLabelFields,
  AutoApproveLabelFields,
  PullRequestDefaultOptionsFields,
  PullRequestFields,
  TitleFields,
} from "./AccountOptionsFields.tsx";
import { LabelsFields } from "./LabelsFields.tsx";
import {
  AutomergeFields,
  BotsFields,
  ChecksFields,
  DefaultDmSettingsFields,
  ExperimentalFeaturesFields,
  IgnoredRepositoriesFields,
  PrLintFields,
  ReviewsFields,
} from "./MoreOptionsFields.tsx";
import {
  PublicHolidaysField,
  formatPublicHolidays,
} from "./PublicHolidaysField.tsx";
import type { AccountOptionsFormValues } from "./accountOptionsForm.ts";
import {
  toAccountOptionsFormValues,
  toAccountOptionsInput,
} from "./accountOptionsForm.ts";
import type { AccountRepository } from "./accountRepository.ts";
import { archivedFlag, archivedRepositoryIdsOf } from "./accountRepository.ts";
import { formatDateTime } from "./formatDateTime.ts";
import { labelRoleTitle } from "./labelRoleTexts.ts";
import { optionDocs, savesBlockedText } from "./optionDescriptions.ts";

const submitErrorToMessage = (error: unknown): string =>
  error instanceof FormValidationError
    ? "Fix the fields above."
    : errorToMessage(error);

const onOff = (value: boolean): string => (value ? "On" : "Off");

const listText = (values: string[]): string =>
  values.length === 0 ? "none" : values.join(", ");

const namesOf = (refs: { name: string }[]): string =>
  listText(refs.map(({ name }) => name));

const repositoryNamesOf = (
  repositories: RepositoryRef[],
  archivedIds: ReadonlySet<number>,
): string =>
  listText(
    repositories.map(({ id, name }) =>
      archivedIds.has(id) ? `${name} (${archivedFlag})` : name,
    ),
  );

const cleanTitleText = (cleanTitle: AccountOptions["cleanTitle"]): string => {
  if (cleanTitle === "conventionalCommit") {
    return "Issue reference and conventional commit prefixes";
  }
  return cleanTitle ? "Issue reference" : "Off";
};

const lintTitleText = (
  lint: AccountOptions["lintPullRequestTitleWithConventionalCommit"],
  archivedIds: ReadonlySet<number>,
): string => {
  if (Array.isArray(lint)) return `In ${repositoryNamesOf(lint, archivedIds)}`;
  return lint ? "In every repository" : "Off";
};

const changedByText = (changedBy: AccountOptionsChangedBySummary): string => {
  const at = `on ${formatDateTime(changedBy.at)}`;
  if (changedBy.via === "migration") return `Copied from the code config ${at}`;
  if (changedBy.via === "repository") {
    return `Last pushed to the repository by ${changedBy.login} ${at}`;
  }
  return `Last changed by ${changedBy.login} ${at}`;
};

interface OptionRowProps {
  label: string;
  description?: string;
  children: ReactNode;
}

function OptionRow({
  label,
  description,
  children,
}: OptionRowProps): ReactNode {
  return (
    <View className="gap-xxs">
      <Text className="font-body-bold text-sm">{label}</Text>
      {children}
      {description ? (
        <Text className="text-sm text-muted">{description}</Text>
      ) : null}
    </View>
  );
}

interface OptionValueProps {
  children: string;
}

function OptionValue({ children }: OptionValueProps): ReactNode {
  return <Text className="font-body text-sm">{children}</Text>;
}

interface ApproveOnLabelRulesValueProps {
  rules: ApproveOnLabel[];
  archivedIds: ReadonlySet<number>;
}

function ApproveOnLabelRulesValue({
  rules,
  archivedIds,
}: ApproveOnLabelRulesValueProps): ReactNode {
  if (rules.length === 0) return <OptionValue>Off</OptionValue>;

  return (
    <View className="gap-sm">
      {rules.map(
        (
          { labelNames, repositories, commitAuthorsTeams, slackChannelOnMerge },
          index,
        ) => (
          <OptionRow
            // oxlint-disable-next-line react/no-array-index-key -- a rule has no id: its position is its identity
            key={index}
            label={`Rule ${index + 1}`}
          >
            <OptionValue>{`Labels: ${listText(labelNames)}`}</OptionValue>
            <OptionValue>{`Repositories: ${repositoryNamesOf(repositories, archivedIds)}`}</OptionValue>
            {commitAuthorsTeams ? (
              <OptionValue>{`Commits of the teams: ${namesOf(commitAuthorsTeams)}`}</OptionValue>
            ) : null}
            {slackChannelOnMerge ? (
              <OptionValue>{`Slack channel on merge: ${slackChannelOnMerge}`}</OptionValue>
            ) : null}
          </OptionRow>
        ),
      )}
    </View>
  );
}

interface AutoApproveLabelValueProps {
  autoApproveLabel: AccountOptions["autoApproveLabel"];
}

function AutoApproveLabelValue({
  autoApproveLabel,
}: AutoApproveLabelValueProps): ReactNode {
  if (!autoApproveLabel) return <OptionValue>Off</OptionValue>;
  const { authors, allowedFiles } = autoApproveLabel;

  return (
    <>
      <OptionValue>{`Authors: ${listText(authors.map(({ login }) => login))}`}</OptionValue>
      <OptionValue>
        {`Allowed files: ${allowedFiles ? listText(allowedFiles) : defaultAllowedFilesDescription}`}
      </OptionValue>
    </>
  );
}

const loginsOf = (users: { login: string }[]): string[] =>
  users.map(({ login }) => login);

const dmSettingsChangesText = (
  settings: AccountOptions["defaultDmSettings"],
): string => {
  const changes = (
    Object.entries(settings) as [MessageCategory, boolean][]
  ).map(
    ([category, enabled]) =>
      `${dmMessageLabels[category]}: ${enabled ? "on" : "off"}`,
  );
  return changes.length === 0 ? "none" : changes.join("; ");
};

interface TitleTicketValueProps {
  ticket: AccountOptions["titleTicket"];
}

function TitleTicketValue({ ticket }: TitleTicketValueProps): ReactNode {
  if (!ticket) return <OptionValue>Off</OptionValue>;
  return (
    <>
      <OptionValue>
        {`${ticket.toolName} ${ticket.noun}, such as ${ticket.exampleKey}, or ${listText(ticket.noTicketMarkers)}`}
      </OptionValue>
      <OptionValue>{`Status: ${ticket.statusName}`}</OptionValue>
      <OptionValue>
        {`Not required in: ${listText(ticket.excludedRepositories)}`}
      </OptionValue>
    </>
  );
}

interface ForcePushWarningValueProps {
  warning: AccountOptions["warnOnForcePushAfterReviewStarted"];
}

function ForcePushWarningValue({
  warning,
}: ForcePushWarningValueProps): ReactNode {
  if (!warning) return <OptionValue>Off</OptionValue>;
  return (
    <>
      <OptionValue>{`Message: ${warning.message}`}</OptionValue>
      <OptionValue>
        {warning.repositories
          ? `In: ${listText(warning.repositories)}`
          : "In every repository"}
      </OptionValue>
    </>
  );
}

interface LabelsValueProps {
  labels: AccountLabels;
}

function LabelsValue({ labels }: LabelsValueProps): ReactNode {
  const enabledRoles = labelRoles.filter((role) => labels.roles[role]);
  const disabledRoles = labelRoles.filter((role) => !labels.roles[role]);

  return (
    <>
      <OptionRow label="Roles">
        {enabledRoles.length === 0 ? <OptionValue>none</OptionValue> : null}
        {enabledRoles.map((role) => (
          <View key={role} className="flex-row flex-wrap items-center gap-sm">
            <Text className="w-[160px] text-sm">{labelRoleTitle(role)}</Text>
            <LabelPill
              name={labels.roles[role]!.name}
              color={labels.roles[role]!.color}
            />
          </View>
        ))}
        {disabledRoles.length > 0 ? (
          <Text className="text-sm text-muted">
            {`Off: ${listText(disabledRoles.map(labelRoleTitle))}`}
          </Text>
        ) : null}
      </OptionRow>
      <OptionRow label="Other labels">
        {labels.extra.length === 0 ? (
          <OptionValue>none</OptionValue>
        ) : (
          <View className="flex-row flex-wrap gap-xs">
            {labels.extra.map(({ name, color }) => (
              <LabelPill key={name} name={name} color={color} />
            ))}
          </View>
        )}
      </OptionRow>
      <OptionRow label={optionDocs.labels.toRemove.title}>
        <OptionValue>{listText(labels.toRemove)}</OptionValue>
      </OptionRow>
    </>
  );
}

interface OptionsCardProps {
  title: string;
  editAriaLabel: string;
  accountLogin: string;
  summary: AccountOptionsSummary;
  blockedText: string | undefined;
  onSave: (options: AccountOptionsInput) => Promise<void>;
  /** the fields of the card's editor, shown to the owners only */
  renderFields: (control: Control<AccountOptionsFormValues>) => ReactNode;
  /** the read-only value of the card */
  children: ReactNode;
}

/**
 * Each card edits its own options in a modal, the form holding every option
 * so that a save keeps the others as stored.
 */
function OptionsCard({
  title,
  editAriaLabel,
  accountLogin,
  summary,
  blockedText,
  onSave,
  renderFields,
  children,
}: OptionsCardProps): ReactNode {
  if (!summary.viewerCanEdit) {
    return <SettingsSection title={title}>{children}</SettingsSection>;
  }

  return (
    <FormEditableSection<AccountOptionsFormValues>
      className="surface surface-md"
      title={title}
      editAriaLabel={editAriaLabel}
      modalTitle={`${title} in ${accountLogin}`}
      modalSize="lg"
      cancelLabel="Cancel"
      submitLabel="Save"
      submitExpectedDurationMs={1000}
      submitErrorToMessage={submitErrorToMessage}
      defaultValues={toAccountOptionsFormValues(summary.options)}
      render={({ control }) => (
        // pb: the modal's opaque sticky footer follows the body with no gap
        // and would cut the shadow of the last button (Add a rule)
        <View className="gap-l pb-xs">
          {blockedText ? (
            <WarningMessage variant="flat">{blockedText}</WarningMessage>
          ) : null}
          {renderFields(control)}
        </View>
      )}
      onSubmit={(values) =>
        onSave(
          toAccountOptionsInput({
            values,
            storedOptions: summary.options,
            accountType: summary.accountType,
          }),
        )
      }
    >
      <View className="gap-sm">{children}</View>
    </FormEditableSection>
  );
}

export interface AccountOptionsSectionProps {
  accountLogin: string;
  summary: AccountOptionsSummary;
  /** the account's repositories, to pick from */
  repositories: AccountRepository[];
  /** the org's teams, to pick from; none on a personal account */
  teams: TeamRef[];
  /** to pick from, and to name the one picked; none while not read */
  publicHolidaysCountries: PublicHolidaysCountry[];
  onSave: (options: AccountOptionsInput) => Promise<void>;
}

/**
 * Any member reads the options; the owners edit each card in a modal. A
 * divergence of the sync repository refuses every save until it is resolved,
 * which the section and each form say.
 */
export function AccountOptionsSection({
  accountLogin,
  summary,
  repositories,
  teams,
  publicHolidaysCountries,
  onSave,
}: AccountOptionsSectionProps): ReactNode {
  const divergence =
    summary.repositorySync && !summary.repositorySync.disabled
      ? summary.repositorySync.divergence
      : undefined;
  const blockedText = divergence
    ? savesBlockedText(divergence.reason)
    : undefined;
  const isOrganization = summary.accountType === "Organization";

  const archivedIds = archivedRepositoryIdsOf(repositories);
  const { options } = summary;
  const cardProps = { accountLogin, summary, blockedText, onSave };

  return (
    <View className="gap-m">
      <View className="gap-xxs">
        <SectionTitle>Options</SectionTitle>
        <Text className="text-sm text-muted">
          {summary.changedBy
            ? changedByText(summary.changedBy)
            : "The defaults: no option was changed yet."}
        </Text>
      </View>
      {blockedText ? (
        <WarningMessage variant="flat">{blockedText}</WarningMessage>
      ) : null}
      <OptionsCard
        {...cardProps}
        title="Pull requests"
        editAriaLabel="Edit the pull request options"
        renderFields={(control) => <PullRequestFields control={control} />}
      >
        <OptionRow
          label={optionDocs.options.autoAssignToCreator.title}
          description={optionDocs.options.autoAssignToCreator.description}
        >
          <OptionValue>{onOff(options.autoAssignToCreator)}</OptionValue>
        </OptionRow>
        <OptionRow
          label={optionDocs.options.requiresReviewRequest.title}
          description={optionDocs.options.requiresReviewRequest.description}
        >
          <OptionValue>{onOff(options.requiresReviewRequest)}</OptionValue>
        </OptionRow>
      </OptionsCard>
      <OptionsCard
        {...cardProps}
        title={optionDocs.options.prDefaultOptions.title}
        editAriaLabel="Edit the default options of the pull request comment"
        renderFields={(control) => (
          <PullRequestDefaultOptionsFields control={control} />
        )}
      >
        <OptionRow label={optionDocs.prDefaultOptions.autoMerge.title}>
          <OptionValue>{onOff(options.prDefaultOptions.autoMerge)}</OptionValue>
        </OptionRow>
        <OptionRow
          label={optionDocs.prDefaultOptions.autoMergeWithSkipCi.title}
        >
          <OptionValue>
            {onOff(options.prDefaultOptions.autoMergeWithSkipCi)}
          </OptionValue>
        </OptionRow>
        <OptionRow label={optionDocs.prDefaultOptions.deleteAfterMerge.title}>
          <OptionValue>
            {onOff(options.prDefaultOptions.deleteAfterMerge)}
          </OptionValue>
        </OptionRow>
        <Text className="text-sm text-muted">
          {optionDocs.options.prDefaultOptions.description}
        </Text>
      </OptionsCard>
      <OptionsCard
        {...cardProps}
        title="Titles"
        editAriaLabel="Edit the title options"
        renderFields={(control) => (
          <TitleFields control={control} repositories={repositories} />
        )}
      >
        <OptionRow label={optionDocs.options.cleanTitle.title}>
          <OptionValue>{cleanTitleText(options.cleanTitle)}</OptionValue>
        </OptionRow>
        <OptionRow
          label={
            optionDocs.options.lintPullRequestTitleWithConventionalCommit.title
          }
        >
          <OptionValue>
            {lintTitleText(
              options.lintPullRequestTitleWithConventionalCommit,
              archivedIds,
            )}
          </OptionValue>
        </OptionRow>
      </OptionsCard>
      <OptionsCard
        {...cardProps}
        title={optionDocs.options.approveOnLabel.title}
        editAriaLabel="Edit the approve on label rules"
        renderFields={(control) => (
          <ApproveOnLabelFields
            control={control}
            repositories={repositories}
            teams={isOrganization ? teams : undefined}
          />
        )}
      >
        <ApproveOnLabelRulesValue
          rules={options.approveOnLabel ?? []}
          archivedIds={archivedIds}
        />
        <Text className="text-sm text-muted">
          {isOrganization
            ? `${optionDocs.options.approveOnLabel.description} ${optionDocs.approveOnLabel.commitAuthorsTeams.description}`
            : optionDocs.options.approveOnLabel.description}
        </Text>
      </OptionsCard>
      <OptionsCard
        {...cardProps}
        title={optionDocs.options.autoApproveLabel.title}
        editAriaLabel="Edit the auto-approve label"
        renderFields={(control) => <AutoApproveLabelFields control={control} />}
      >
        <AutoApproveLabelValue autoApproveLabel={options.autoApproveLabel} />
        <Text className="text-sm text-muted">
          {optionDocs.options.autoApproveLabel.description}
        </Text>
      </OptionsCard>
      <OptionsCard
        {...cardProps}
        title={optionDocs.options.labels.title}
        editAriaLabel="Edit the labels"
        renderFields={(control) => <LabelsFields control={control} />}
      >
        <LabelsValue labels={options.labels} />
        <Text className="text-sm text-muted">
          {optionDocs.options.labels.description}
        </Text>
      </OptionsCard>
      <OptionsCard
        {...cardProps}
        title="Pull request lint"
        editAriaLabel="Edit the pull request lint"
        renderFields={(control) => <PrLintFields control={control} />}
      >
        <OptionRow label="Ticket at the end of titles">
          <TitleTicketValue ticket={options.titleTicket} />
        </OptionRow>
        <OptionRow label={optionDocs.options.requireDescription.title}>
          <OptionValue>{onOff(options.requireDescription)}</OptionValue>
        </OptionRow>
        <OptionRow label={optionDocs.options.suggestBranchName.title}>
          <OptionValue>{onOff(options.suggestBranchName)}</OptionValue>
        </OptionRow>
        <OptionRow label={optionDocs.allowedBaseBranches.patterns.title}>
          <OptionValue>
            {options.allowedBaseBranches
              ? listText(options.allowedBaseBranches.patterns)
              : "any"}
          </OptionValue>
        </OptionRow>
      </OptionsCard>
      <OptionsCard
        {...cardProps}
        title="Repositories"
        editAriaLabel="Edit the ignored repositories"
        renderFields={(control) => (
          <IgnoredRepositoriesFields control={control} />
        )}
      >
        <OptionRow
          label={optionDocs.options.ignoredRepositories.title}
          description={optionDocs.options.ignoredRepositories.description}
        >
          <OptionValue>{listText(options.ignoredRepositories)}</OptionValue>
        </OptionRow>
      </OptionsCard>
      <OptionsCard
        {...cardProps}
        title="Automerge"
        editAriaLabel="Edit the automerge options"
        renderFields={(control) => <AutomergeFields control={control} />}
      >
        <OptionRow label="Automerge">
          <OptionValue>{onOff(!options.disableAutoMerge)}</OptionValue>
        </OptionRow>
        <OptionRow label="Wait for the approval of">
          <OptionValue>
            {options.restrictAutoMergeTo
              ? listText(loginsOf(options.restrictAutoMergeTo))
              : "anyone"}
          </OptionValue>
        </OptionRow>
        <OptionRow label={optionDocs.options.autoMergeRenovateWithSkipCi.title}>
          <OptionValue>
            {onOff(options.autoMergeRenovateWithSkipCi)}
          </OptionValue>
        </OptionRow>
        <OptionRow
          label={
            optionDocs.options.onlyEnforceProgressWhenAutomergeEnabled.title
          }
        >
          <OptionValue>
            {onOff(options.onlyEnforceProgressWhenAutomergeEnabled)}
          </OptionValue>
        </OptionRow>
        <OptionRow label={optionDocs.options.disableBypassMergeFor.title}>
          <OptionValue>{listText(options.disableBypassMergeFor)}</OptionValue>
        </OptionRow>
      </OptionsCard>
      <OptionsCard
        {...cardProps}
        title="Reviews"
        editAriaLabel="Edit the review options"
        renderFields={(control) => <ReviewsFields control={control} />}
      >
        <OptionRow
          label={optionDocs.options.autoReviewers.title}
          description={optionDocs.options.autoReviewers.description}
        >
          <OptionValue>{listText(loginsOf(options.autoReviewers))}</OptionValue>
        </OptionRow>
        <OptionRow
          label={optionDocs.options.warnOnForcePushAfterReviewStarted.title}
        >
          <ForcePushWarningValue
            warning={options.warnOnForcePushAfterReviewStarted}
          />
        </OptionRow>
      </OptionsCard>
      <OptionsCard
        {...cardProps}
        title="Checks"
        editAriaLabel="Edit the checks allowed to fail"
        renderFields={(control) => <ChecksFields control={control} />}
      >
        <OptionRow
          label={optionDocs.options.checksAllowedToFail.title}
          description={optionDocs.options.checksAllowedToFail.description}
        >
          <OptionValue>{listText(options.checksAllowedToFail)}</OptionValue>
        </OptionRow>
      </OptionsCard>
      <OptionsCard
        {...cardProps}
        title="Bots and apps"
        editAriaLabel="Edit the bots and apps"
        renderFields={(control) => <BotsFields control={control} />}
      >
        <OptionRow
          label={optionDocs.options.botUsers.title}
          description={optionDocs.options.botUsers.description}
        >
          <OptionValue>{listText(loginsOf(options.botUsers))}</OptionValue>
        </OptionRow>
        <OptionRow
          label={optionDocs.options.trustedApprovalApps.title}
          description={optionDocs.options.trustedApprovalApps.description}
        >
          <OptionValue>
            {listText(loginsOf(options.trustedApprovalApps))}
          </OptionValue>
        </OptionRow>
      </OptionsCard>
      <OptionsCard
        {...cardProps}
        title="Stats"
        editAriaLabel="Edit the stats options"
        renderFields={(control) => (
          <PublicHolidaysField
            control={control}
            countries={publicHolidaysCountries}
          />
        )}
      >
        <OptionRow
          label={optionDocs.options.publicHolidays.title}
          description={optionDocs.options.publicHolidays.description}
        >
          <OptionValue>
            {options.publicHolidays
              ? formatPublicHolidays(
                  options.publicHolidays,
                  publicHolidaysCountries,
                )
              : "none"}
          </OptionValue>
        </OptionRow>
      </OptionsCard>
      <OptionsCard
        {...cardProps}
        title={optionDocs.options.defaultDmSettings.title}
        editAriaLabel="Edit the default direct messages"
        renderFields={(control) => (
          <DefaultDmSettingsFields control={control} />
        )}
      >
        <OptionRow
          label="Changed from reviewflow's defaults"
          description={optionDocs.options.defaultDmSettings.description}
        >
          <OptionValue>
            {dmSettingsChangesText(options.defaultDmSettings)}
          </OptionValue>
        </OptionRow>
      </OptionsCard>
      <OptionsCard
        {...cardProps}
        title={optionDocs.options.experimentalFeatures.title}
        editAriaLabel="Edit the experimental features"
        renderFields={(control) => (
          <ExperimentalFeaturesFields control={control} />
        )}
      >
        <OptionRow
          label={
            optionDocs.experimentalFeatures.conventionalCommitBangBreakingChange
              .title
          }
        >
          <OptionValue>
            {onOff(
              options.experimentalFeatures.conventionalCommitBangBreakingChange,
            )}
          </OptionValue>
        </OptionRow>
        <OptionRow
          label={optionDocs.experimentalFeatures.autoCloseAbandonedPrs.title}
        >
          <OptionValue>
            {onOff(options.experimentalFeatures.autoCloseAbandonedPrs)}
          </OptionValue>
        </OptionRow>
      </OptionsCard>
    </View>
  );
}
