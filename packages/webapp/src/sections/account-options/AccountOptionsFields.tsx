import type {
  AccountOptionsAccountType,
  RepositoryRef,
  TeamRef,
} from "@reviewflow/modules";
import {
  Checkbox,
  FormField,
  FormFieldArray,
  InputText,
  Radio,
  RadioGroup,
  Text,
  View,
  WarningMessage,
} from "alouette";
import type { ReactNode } from "react";
import type { Control } from "react-hook-form";
import { Controller, useWatch } from "react-hook-form";
import { RefsPicker } from "./RefsPicker.tsx";
import type { AccountOptionsFormValues } from "./accountOptionsForm.ts";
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

interface FieldsGroupProps {
  title: string;
  description?: string;
  children: ReactNode;
}

function FieldsGroup({
  title,
  description,
  children,
}: FieldsGroupProps): ReactNode {
  return (
    <View className="gap-sm">
      <View className="gap-xxs">
        <Text className="font-heading-bold text-lg">{title}</Text>
        {description ? (
          <Text className="text-sm text-muted">{description}</Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

interface ControlProps {
  control: FormControl;
}

interface RepositoriesControlProps extends ControlProps {
  repositories: AccountRepository[];
}

interface RepositoriesFieldProps extends RepositoriesControlProps {
  name: "approveOnLabelRepositories" | "lintTitleRepositories";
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
  | "approveOnLabelEnabled"
  | "approveOnLabelRestrictToTeams"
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

function PullRequestFields({ control }: ControlProps): ReactNode {
  return (
    <FieldsGroup title="Pull requests">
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
    </FieldsGroup>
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

function TitleFields({
  control,
  repositories,
}: RepositoriesControlProps): ReactNode {
  return (
    <FieldsGroup title="Titles">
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
    </FieldsGroup>
  );
}

interface CommitAuthorsTeamsFieldsProps extends ControlProps {
  teams: TeamRef[];
}

function CommitAuthorsTeamsFields({
  control,
  teams,
}: CommitAuthorsTeamsFieldsProps): ReactNode {
  const restrictToTeams = useWatch({
    control,
    name: "approveOnLabelRestrictToTeams",
  });

  return (
    <>
      <CheckboxField
        control={control}
        name="approveOnLabelRestrictToTeams"
        label="Only commits of members of some teams"
      />
      <Text className="text-sm text-muted">
        {commitAuthorsTeamsDescription}
      </Text>
      {restrictToTeams ? (
        <FormField
          control={control}
          name="approveOnLabelTeams"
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

interface ApproveOnLabelFieldsProps extends RepositoriesControlProps {
  /** absent on a personal account, which has no teams */
  teams: TeamRef[] | undefined;
}

function ApproveOnLabelFields({
  control,
  repositories,
  teams,
}: ApproveOnLabelFieldsProps): ReactNode {
  const enabled = useWatch({ control, name: "approveOnLabelEnabled" });

  return (
    <FieldsGroup
      title="Approve on label"
      description={approveOnLabelDescription}
    >
      <CheckboxField
        control={control}
        name="approveOnLabelEnabled"
        label="Approve when one of these labels is added"
      />
      {enabled ? (
        <>
          <FormFieldArray
            control={control}
            name="approveOnLabelNames"
            label="Labels"
            emptyValue=""
            minSize={1}
            addLabel="Add a label"
            render={({ name, label }) => (
              <FormField
                control={control}
                name={name}
                label={label}
                required="Name the label."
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
            name="approveOnLabelRepositories"
            label="Repositories"
          />
          {teams ? (
            <CommitAuthorsTeamsFields control={control} teams={teams} />
          ) : null}
        </>
      ) : null}
    </FieldsGroup>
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

function AutoApproveLabelFields({ control }: ControlProps): ReactNode {
  const enabled = useWatch({ control, name: "autoApproveLabelEnabled" });

  return (
    <FieldsGroup
      title="Auto-approve label"
      description={autoApproveLabelDescription}
    >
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
    </FieldsGroup>
  );
}

interface AccountOptionsFieldsProps extends ControlProps {
  accountType: AccountOptionsAccountType;
  repositories: AccountRepository[];
  teams: TeamRef[];
  /** set while a divergence of the sync repository refuses every save */
  savesBlockedText: string | undefined;
}

export function AccountOptionsFields({
  control,
  accountType,
  repositories,
  teams,
  savesBlockedText,
}: AccountOptionsFieldsProps): ReactNode {
  return (
    <View className="gap-l">
      {savesBlockedText ? (
        <WarningMessage variant="flat">{savesBlockedText}</WarningMessage>
      ) : null}
      <PullRequestFields control={control} />
      <TitleFields control={control} repositories={repositories} />
      <ApproveOnLabelFields
        control={control}
        repositories={repositories}
        teams={accountType === "Organization" ? teams : undefined}
      />
      <AutoApproveLabelFields control={control} />
    </View>
  );
}
