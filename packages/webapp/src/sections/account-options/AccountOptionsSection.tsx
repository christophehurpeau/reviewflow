import type {
  AccountOptions,
  AccountOptionsChangedBySummary,
  AccountOptionsInput,
  AccountOptionsSummary,
  RepositoryRef,
  TeamRef,
} from "@reviewflow/modules";
import {
  FormEditableSection,
  FormValidationError,
  Text,
  View,
  WarningMessage,
} from "alouette";
import type { ReactNode } from "react";
import { SettingsSection } from "#/components/settings-section.tsx";
import { errorToMessage } from "#/errorToMessage.ts";
import { AccountOptionsFields } from "./AccountOptionsFields.tsx";
import type { AccountOptionsFormValues } from "./accountOptionsForm.ts";
import {
  toAccountOptionsFormValues,
  toAccountOptionsInput,
} from "./accountOptionsForm.ts";
import type { AccountRepository } from "./accountRepository.ts";
import { archivedFlag, archivedRepositoryIdsOf } from "./accountRepository.ts";
import { formatDateTime } from "./formatDateTime.ts";
import {
  approveOnLabelDescription,
  autoApproveLabelDescription,
  autoAssignDescription,
  commitAuthorsTeamsDescription,
  defaultAllowedFilesDescription,
  requiresReviewRequestDescription,
  savesBlockedText,
} from "./optionDescriptions.ts";

const sectionTitle = "Options";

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

interface ApproveOnLabelValueProps {
  approveOnLabel: AccountOptions["approveOnLabel"];
  archivedIds: ReadonlySet<number>;
}

function ApproveOnLabelValue({
  approveOnLabel,
  archivedIds,
}: ApproveOnLabelValueProps): ReactNode {
  if (!approveOnLabel) return <OptionValue>Off</OptionValue>;
  const { labelNames, repositories, commitAuthorsTeams } = approveOnLabel;

  return (
    <>
      <OptionValue>{`Labels: ${listText(labelNames)}`}</OptionValue>
      <OptionValue>{`Repositories: ${repositoryNamesOf(repositories, archivedIds)}`}</OptionValue>
      {commitAuthorsTeams ? (
        <OptionValue>{`Commits of the teams: ${namesOf(commitAuthorsTeams)}`}</OptionValue>
      ) : null}
    </>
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

interface AccountOptionsBodyProps {
  summary: AccountOptionsSummary;
  archivedIds: ReadonlySet<number>;
  blockedText: string | undefined;
}

function AccountOptionsBody({
  summary,
  archivedIds,
  blockedText,
}: AccountOptionsBodyProps): ReactNode {
  const { options } = summary;

  return (
    <View className="gap-m">
      {blockedText ? (
        <WarningMessage variant="flat">{blockedText}</WarningMessage>
      ) : null}
      <Text className="text-sm text-muted">
        {summary.changedBy
          ? changedByText(summary.changedBy)
          : "The defaults: no option was changed yet."}
      </Text>
      <OptionRow
        label="Assign to the author"
        description={autoAssignDescription}
      >
        <OptionValue>{onOff(options.autoAssignToCreator)}</OptionValue>
      </OptionRow>
      <OptionRow
        label="Require a review on every pull request"
        description={requiresReviewRequestDescription}
      >
        <OptionValue>{onOff(options.requiresReviewRequest)}</OptionValue>
      </OptionRow>
      <OptionRow label="Clean titles">
        <OptionValue>{cleanTitleText(options.cleanTitle)}</OptionValue>
      </OptionRow>
      <OptionRow label="Lint titles with conventional commit">
        <OptionValue>
          {lintTitleText(
            options.lintPullRequestTitleWithConventionalCommit,
            archivedIds,
          )}
        </OptionValue>
      </OptionRow>
      <OptionRow
        label="Approve on label"
        description={
          summary.accountType === "Organization"
            ? `${approveOnLabelDescription} ${commitAuthorsTeamsDescription}`
            : approveOnLabelDescription
        }
      >
        <ApproveOnLabelValue
          approveOnLabel={options.approveOnLabel}
          archivedIds={archivedIds}
        />
      </OptionRow>
      <OptionRow
        label="Auto-approve label"
        description={autoApproveLabelDescription}
      >
        <AutoApproveLabelValue autoApproveLabel={options.autoApproveLabel} />
      </OptionRow>
    </View>
  );
}

export interface AccountOptionsSectionProps {
  accountLogin: string;
  summary: AccountOptionsSummary;
  /** the account's repositories, to pick from */
  repositories: AccountRepository[];
  /** the org's teams, to pick from; none on a personal account */
  teams: TeamRef[];
  onSave: (options: AccountOptionsInput) => Promise<void>;
}

/**
 * Any member reads the options; the owners edit them in a modal. A divergence
 * of the sync repository refuses every save until it is resolved, which the
 * section and the form both say.
 */
export function AccountOptionsSection({
  accountLogin,
  summary,
  repositories,
  teams,
  onSave,
}: AccountOptionsSectionProps): ReactNode {
  const divergence =
    summary.repositorySync && !summary.repositorySync.disabled
      ? summary.repositorySync.divergence
      : undefined;
  const blockedText = divergence
    ? savesBlockedText(divergence.reason)
    : undefined;

  const archivedIds = archivedRepositoryIdsOf(repositories);

  if (!summary.viewerCanEdit) {
    return (
      <SettingsSection title={sectionTitle}>
        <AccountOptionsBody
          summary={summary}
          archivedIds={archivedIds}
          blockedText={blockedText}
        />
        <Text className="text-sm text-muted">
          {`Only the owners of ${accountLogin} can change these options.`}
        </Text>
      </SettingsSection>
    );
  }

  return (
    <FormEditableSection<AccountOptionsFormValues>
      className="surface surface-md"
      title={sectionTitle}
      editAriaLabel="Edit the options"
      modalTitle={`Options of ${accountLogin}`}
      modalSize="lg"
      cancelLabel="Cancel"
      submitLabel="Save"
      submitExpectedDurationMs={1000}
      submitErrorToMessage={submitErrorToMessage}
      defaultValues={toAccountOptionsFormValues(summary.options)}
      render={({ control }) => (
        <AccountOptionsFields
          control={control}
          accountType={summary.accountType}
          repositories={repositories}
          teams={teams}
          savesBlockedText={blockedText}
        />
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
      <AccountOptionsBody
        summary={summary}
        archivedIds={archivedIds}
        blockedText={blockedText}
      />
    </FormEditableSection>
  );
}
