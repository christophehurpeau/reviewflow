import type {
  ExperimentalFeatures,
  MessageCategory,
  PullRequestDefaultOptions,
  RepositoryRef,
  TeamRef,
} from "@reviewflow/modules";
import {
  defaultAllowedFilesDescription,
  isSlackChannelId,
} from "@reviewflow/modules";
import {
  Box,
  Checkbox,
  FormField,
  FormFieldArray,
  InputText,
  Radio,
  RadioGroup,
  Text,
  View,
} from "alouette";
import type { ReactNode } from "react";
import type { Control } from "react-hook-form";
import { Controller, useWatch } from "react-hook-form";
import { ListItemTextField } from "./ListItemTextField.tsx";
import { RefsPicker } from "./RefsPicker.tsx";
import type { AccountOptionsFormValues } from "./accountOptionsForm.ts";
import { emptyApproveOnLabelRule } from "./accountOptionsForm.ts";
import type { AccountRepository } from "./accountRepository.ts";
import {
  archivedFlag,
  archivedRepositoryIdsOf,
  toPickableRepositories,
} from "./accountRepository.ts";
import { optionDocs } from "./optionDescriptions.ts";

type FormControl = Control<AccountOptionsFormValues>;

const pickAtLeastOneTeam = (teams: TeamRef[]): string | undefined =>
  teams.length > 0 ? undefined : "Pick at least one team.";

interface FieldsDescriptionProps {
  children: string;
}

function FieldsDescription({ children }: FieldsDescriptionProps): ReactNode {
  return <Text className="text-sm text-muted">{children}</Text>;
}

export interface ControlProps {
  control: FormControl;
}

interface RepositoriesControlProps extends ControlProps {
  repositories: AccountRepository[];
}

interface RepositoriesFieldProps extends RepositoriesControlProps {
  name: `approveOnLabelRules.${number}.repositories` | "lintTitleRepositories";
  label: string;
}

function RepositoriesField({
  control,
  repositories,
  name,
  label,
}: RepositoriesFieldProps): ReactNode {
  const archivedIds = archivedRepositoryIdsOf(repositories);

  const validate = (picked: RepositoryRef[]): string | undefined => {
    if (picked.length === 0) return "Pick at least one repository.";
    const archived = picked.find(({ id }) => archivedIds.has(id));
    return archived
      ? `Remove ${archived.name}: an archived repository cannot be saved.`
      : undefined;
  };

  return (
    <FormField
      control={control}
      name={name}
      label={label}
      validate={validate}
      render={({ field, labelId, describedBy, invalid }) => (
        <RefsPicker
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          invalid={invalid}
          options={toPickableRepositories(repositories)}
          value={field.value}
          flagOf={({ id }) => (archivedIds.has(id) ? archivedFlag : undefined)}
          emptyText="No repository picked."
          addPlaceholder="Add a repository"
          filterPlaceholder="Filter repositories"
          onChange={field.onChange}
        />
      )}
    />
  );
}

type BooleanFieldName =
  | `approveOnLabelRules.${number}.restrictToTeams`
  | `defaultDmSettings.${MessageCategory}`
  | `experimentalFeatures.${keyof ExperimentalFeatures}`
  | `prDefaultOptions.${keyof PullRequestDefaultOptions}`
  | "allowedBaseBranchesEnabled"
  | "autoApproveLabelEnabled"
  | "autoAssignToCreator"
  | "autoMergeRenovateWithSkipCi"
  | "disableAutoMerge"
  | "forcePushWarningEnabled"
  | "onlyEnforceProgressWhenAutomergeEnabled"
  | "requireDescription"
  | "requiresReviewRequest"
  | "restrictAutoMergeToEnabled"
  | "suggestBranchName"
  | "titleTicketEnabled";

export interface CheckboxFieldProps extends ControlProps {
  name: BooleanFieldName;
  label: string;
}

/** the checkbox names itself: a FormField label above it would repeat it */
export function CheckboxField({
  control,
  name,
  label,
}: CheckboxFieldProps): ReactNode {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <Checkbox
          label={label}
          checked={field.value}
          onValueChange={field.onChange}
        />
      )}
    />
  );
}

export function PullRequestFields({ control }: ControlProps): ReactNode {
  return (
    <View className="gap-sm">
      <CheckboxField
        control={control}
        name="autoAssignToCreator"
        label={optionDocs.options.autoAssignToCreator.title}
      />
      <Text className="text-sm text-muted">
        {optionDocs.options.autoAssignToCreator.description}
      </Text>
      <CheckboxField
        control={control}
        name="requiresReviewRequest"
        label={optionDocs.options.requiresReviewRequest.title}
      />
      <Text className="text-sm text-muted">
        {optionDocs.options.requiresReviewRequest.description}
      </Text>
    </View>
  );
}

export function PullRequestDefaultOptionsFields({
  control,
}: ControlProps): ReactNode {
  return (
    <View className="gap-sm">
      <FieldsDescription>
        {optionDocs.options.prDefaultOptions.description}
      </FieldsDescription>
      <CheckboxField
        control={control}
        name="prDefaultOptions.autoMerge"
        label={optionDocs.prDefaultOptions.autoMerge.title}
      />
      <CheckboxField
        control={control}
        name="prDefaultOptions.autoMergeWithSkipCi"
        label={optionDocs.prDefaultOptions.autoMergeWithSkipCi.title}
      />
      <CheckboxField
        control={control}
        name="prDefaultOptions.deleteAfterMerge"
        label={optionDocs.prDefaultOptions.deleteAfterMerge.title}
      />
    </View>
  );
}

function LintTitleRepositoriesField({
  control,
  repositories,
}: RepositoriesControlProps): ReactNode {
  const lintTitle = useWatch({ control, name: "lintTitle" });
  if (lintTitle !== "selected") return null;

  return (
    <RepositoriesField
      control={control}
      repositories={repositories}
      name="lintTitleRepositories"
      label="Repositories whose titles are linted"
    />
  );
}

export function TitleFields({
  control,
  repositories,
}: RepositoriesControlProps): ReactNode {
  return (
    <View className="gap-m">
      <FormField
        control={control}
        name="cleanTitle"
        label={optionDocs.options.cleanTitle.title}
        render={({ field, labelId }) => (
          <RadioGroup
            aria-labelledby={labelId}
            value={field.value}
            onValueChange={field.onChange}
          >
            <Radio value="off" label="Keep titles as written" />
            <Radio
              value="on"
              label="Normalize the issue reference at the end (abc 123 becomes ABC-123)"
            />
            <Radio
              value="conventionalCommit"
              label="Also turn prefixes into conventional commit types (Feat/ becomes feat:)"
            />
          </RadioGroup>
        )}
      />
      <FormField
        control={control}
        name="lintTitle"
        label={
          optionDocs.options.lintPullRequestTitleWithConventionalCommit.title
        }
        render={({ field, labelId }) => (
          <RadioGroup
            aria-labelledby={labelId}
            value={field.value}
            onValueChange={field.onChange}
          >
            <Radio value="all" label="In every repository" />
            <Radio value="none" label="In no repository" />
            <Radio value="selected" label="In the selected repositories" />
          </RadioGroup>
        )}
      />
      <LintTitleRepositoriesField
        control={control}
        repositories={repositories}
      />
    </View>
  );
}

interface ApproveOnLabelRuleControlProps extends ControlProps {
  /** the rule's path prefix, `approveOnLabelRules.<index>` */
  name: `approveOnLabelRules.${number}`;
}

interface CommitAuthorsTeamsFieldsProps extends ApproveOnLabelRuleControlProps {
  teams: TeamRef[];
}

function CommitAuthorsTeamsFields({
  control,
  name,
  teams,
}: CommitAuthorsTeamsFieldsProps): ReactNode {
  const restrictToTeams = useWatch({
    control,
    name: `${name}.restrictToTeams`,
  });

  return (
    <>
      <CheckboxField
        control={control}
        name={`${name}.restrictToTeams`}
        label={optionDocs.approveOnLabel.commitAuthorsTeams.title}
      />
      <Text className="text-sm text-muted">
        {optionDocs.approveOnLabel.commitAuthorsTeams.description}
      </Text>
      {restrictToTeams ? (
        <FormField
          control={control}
          name={`${name}.teams`}
          label="Teams"
          validate={pickAtLeastOneTeam}
          render={({ field, labelId, describedBy, invalid }) => (
            <RefsPicker
              aria-labelledby={labelId}
              aria-describedby={describedBy}
              invalid={invalid}
              options={teams}
              value={field.value}
              emptyText="No team picked."
              addPlaceholder="Add a team"
              filterPlaceholder="Filter teams"
              onChange={field.onChange}
            />
          )}
        />
      ) : null}
    </>
  );
}

function SlackChannelOnMergeField({
  control,
  name,
}: ApproveOnLabelRuleControlProps): ReactNode {
  return (
    <>
      <Text className="text-sm text-muted">
        {optionDocs.approveOnLabel.slackChannelOnMerge.description}
      </Text>
      <FormField
        control={control}
        name={`${name}.slackChannelOnMerge`}
        label={optionDocs.approveOnLabel.slackChannelOnMerge.title}
        validate={(value: string) =>
          value.trim() === "" || isSlackChannelId(value.trim())
            ? undefined
            : "Write the id of the channel, such as C0123ABCD."
        }
        render={({ field, labelId, describedBy, invalid }) => (
          <InputText
            ref={field.ref}
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            invalid={invalid}
            value={field.value}
            placeholder="C0123ABCD"
            onChangeText={field.onChange}
            onBlur={field.onBlur}
          />
        )}
      />
    </>
  );
}

interface ApproveOnLabelRuleFieldsProps
  extends ApproveOnLabelRuleControlProps, RepositoriesControlProps {
  /** `Rules <n>`, naming the rule's fields */
  label: string;
  /** absent on a personal account, which has no teams */
  teams: TeamRef[] | undefined;
}

function ApproveOnLabelRuleFields({
  control,
  name,
  label,
  repositories,
  teams,
}: ApproveOnLabelRuleFieldsProps): ReactNode {
  return (
    <Box
      role="group"
      aria-label={label}
      className="lowered gap-sm rounded-md p-m"
    >
      <FormFieldArray
        control={control}
        name={`${name}.labelNames`}
        label={optionDocs.approveOnLabel.labelNames.title}
        emptyValue=""
        minSize={1}
        addLabel="Add a label"
        render={({ name: labelName, label: labelLabel }) => (
          <ListItemTextField
            control={control}
            name={labelName}
            label={labelLabel}
            requiredMessage="Name the label."
            placeholder="risk: low"
          />
        )}
      />
      <RepositoriesField
        control={control}
        repositories={repositories}
        name={`${name}.repositories`}
        label={optionDocs.approveOnLabel.repositories.title}
      />
      {teams ? (
        <CommitAuthorsTeamsFields control={control} name={name} teams={teams} />
      ) : null}
      <SlackChannelOnMergeField control={control} name={name} />
    </Box>
  );
}

interface ApproveOnLabelFieldsProps extends RepositoriesControlProps {
  /** absent on a personal account, which has no teams */
  teams: TeamRef[] | undefined;
}

export function ApproveOnLabelFields({
  control,
  repositories,
  teams,
}: ApproveOnLabelFieldsProps): ReactNode {
  return (
    <View className="gap-m">
      <FieldsDescription>
        {optionDocs.options.approveOnLabel.description}
      </FieldsDescription>
      <FormFieldArray
        control={control}
        name="approveOnLabelRules"
        label="Rules"
        emptyValue={emptyApproveOnLabelRule}
        addLabel="Add a rule"
        render={({ name, label }) => (
          <ApproveOnLabelRuleFields
            control={control}
            name={name}
            label={label}
            repositories={repositories}
            teams={teams}
          />
        )}
      />
    </View>
  );
}

function AllowedFilesFields({ control }: ControlProps): ReactNode {
  const allowedFiles = useWatch({
    control,
    name: "autoApproveLabelAllowedFiles",
  });

  return (
    <>
      <FormField
        control={control}
        name="autoApproveLabelAllowedFiles"
        label={optionDocs.autoApproveLabel.allowedFiles.title}
        render={({ field, labelId }) => (
          <RadioGroup
            aria-labelledby={labelId}
            value={field.value}
            onValueChange={field.onChange}
          >
            <Radio
              value="default"
              label={`The default: ${defaultAllowedFilesDescription}`}
            />
            <Radio value="custom" label="These glob patterns" />
          </RadioGroup>
        )}
      />
      {allowedFiles === "custom" ? (
        <FormFieldArray
          control={control}
          name="autoApproveLabelAllowedFilesList"
          label="Patterns"
          emptyValue=""
          minSize={1}
          addLabel="Add a pattern"
          render={({ name, label }) => (
            <ListItemTextField
              control={control}
              name={name}
              label={label}
              requiredMessage="Write the pattern."
              placeholder="**/package.json"
            />
          )}
        />
      ) : null}
    </>
  );
}

export function AutoApproveLabelFields({ control }: ControlProps): ReactNode {
  const enabled = useWatch({ control, name: "autoApproveLabelEnabled" });

  return (
    <View className="gap-sm">
      <FieldsDescription>
        {optionDocs.options.autoApproveLabel.description}
      </FieldsDescription>
      <CheckboxField
        control={control}
        name="autoApproveLabelEnabled"
        label={optionDocs.autoApproveLabel.authors.title}
      />
      {enabled ? (
        <>
          <FormFieldArray
            control={control}
            name="autoApproveLabelAuthors"
            label="Authors"
            details="GitHub logins, such as renovate[bot]."
            emptyValue=""
            minSize={1}
            addLabel="Add an author"
            render={({ name, label }) => (
              <ListItemTextField
                control={control}
                name={name}
                label={label}
                requiredMessage="Write the login."
                placeholder="renovate[bot]"
              />
            )}
          />
          <AllowedFilesFields control={control} />
        </>
      ) : null}
    </View>
  );
}
