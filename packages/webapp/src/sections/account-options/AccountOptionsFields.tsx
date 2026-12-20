import type { RepositoryRef, TeamRef } from "@reviewflow/modules";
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
import { RefsPicker } from "./RefsPicker.tsx";
import type { AccountOptionsFormValues } from "./accountOptionsForm.ts";
import { emptyApproveOnLabelRule } from "./accountOptionsForm.ts";
import type { AccountRepository } from "./accountRepository.ts";
import {
  archivedFlag,
  archivedRepositoryIdsOf,
  toPickableRepositories,
} from "./accountRepository.ts";
import {
  approveOnLabelDescription,
  autoApproveLabelDescription,
  autoAssignDescription,
  commitAuthorsTeamsDescription,
  defaultAllowedFilesDescription,
  requiresReviewRequestDescription,
} from "./optionDescriptions.ts";

type FormControl = Control<AccountOptionsFormValues>;

const pickAtLeastOneTeam = (teams: TeamRef[]): string | undefined =>
  teams.length > 0 ? undefined : "Pick at least one team.";

interface FieldsDescriptionProps {
  children: string;
}

function FieldsDescription({ children }: FieldsDescriptionProps): ReactNode {
  return <Text className="text-sm text-muted">{children}</Text>;
}

interface ControlProps {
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
  | "autoApproveLabelEnabled"
  | "autoAssignToCreator"
  | "requiresReviewRequest";

interface CheckboxFieldProps extends ControlProps {
  name: BooleanFieldName;
  label: string;
}

/** the checkbox names itself: a FormField label above it would repeat it */
function CheckboxField({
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
        label="Assign to the author"
      />
      <Text className="text-sm text-muted">{autoAssignDescription}</Text>
      <CheckboxField
        control={control}
        name="requiresReviewRequest"
        label="Require a review on every pull request"
      />
      <Text className="text-sm text-muted">
        {requiresReviewRequestDescription}
      </Text>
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
        label="Clean titles"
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
        label="Lint titles with conventional commit"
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
        label="Only commits of members of some teams"
      />
      <Text className="text-sm text-muted">
        {commitAuthorsTeamsDescription}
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
    <Box className="lowered gap-sm rounded-md p-m">
      <Text className="font-body-bold">{label}</Text>
      <FormFieldArray
        control={control}
        name={`${name}.labelNames`}
        label="Labels"
        emptyValue=""
        minSize={1}
        addLabel="Add a label"
        render={({ name: labelName, label: labelLabel }) => (
          <FormField
            control={control}
            name={labelName}
            label={labelLabel}
            required="Name the label."
            render={({ field, labelId, describedBy, invalid, required }) => (
              <InputText
                ref={field.ref}
                value={field.value}
                aria-labelledby={labelId}
                aria-describedby={describedBy}
                aria-required={required}
                invalid={invalid}
                placeholder="risk: low"
                onChangeText={field.onChange}
                onBlur={field.onBlur}
              />
            )}
          />
        )}
      />
      <RepositoriesField
        control={control}
        repositories={repositories}
        name={`${name}.repositories`}
        label="Repositories"
      />
      {teams ? (
        <CommitAuthorsTeamsFields control={control} name={name} teams={teams} />
      ) : null}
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
      <FieldsDescription>{approveOnLabelDescription}</FieldsDescription>
      <FormFieldArray
        control={control}
        name="approveOnLabelRules"
        label="Rules"
        details="Each rule approves on its own: one holding is enough."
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
        label="Allowed files"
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
            <FormField
              control={control}
              name={name}
              label={label}
              required="Write the pattern."
              render={({ field, labelId, describedBy, invalid, required }) => (
                <InputText
                  ref={field.ref}
                  value={field.value}
                  aria-labelledby={labelId}
                  aria-describedby={describedBy}
                  aria-required={required}
                  invalid={invalid}
                  placeholder="**/package.json"
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                />
              )}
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
      <FieldsDescription>{autoApproveLabelDescription}</FieldsDescription>
      <CheckboxField
        control={control}
        name="autoApproveLabelEnabled"
        label="Approve the pull requests of these authors"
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
              <FormField
                control={control}
                name={name}
                label={label}
                required="Write the login."
                render={({
                  field,
                  labelId,
                  describedBy,
                  invalid,
                  required,
                }) => (
                  <InputText
                    ref={field.ref}
                    value={field.value}
                    aria-labelledby={labelId}
                    aria-describedby={describedBy}
                    aria-required={required}
                    invalid={invalid}
                    placeholder="renovate[bot]"
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                  />
                )}
              />
            )}
          />
          <AllowedFilesFields control={control} />
        </>
      ) : null}
    </View>
  );
}
