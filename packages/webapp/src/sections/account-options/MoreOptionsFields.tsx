import {
  FormField,
  FormFieldArray,
  InputText,
  Radio,
  RadioGroup,
  Text,
  View,
} from "alouette";
import type { ReactNode } from "react";
import { useWatch } from "react-hook-form";
import { dmMessageCategories, dmMessageLabels } from "#/dm/dmMessageLabels.ts";
import type { ControlProps } from "./AccountOptionsFields.tsx";
import { CheckboxField } from "./AccountOptionsFields.tsx";
import { ListItemTextField } from "./ListItemTextField.tsx";
import { emptyTicketLink } from "./accountOptionsForm.ts";
import { optionDocs } from "./optionDescriptions.ts";

type StringListName =
  | "allowedBaseBranchPatterns"
  | "autoReviewers"
  | "botUsers"
  | "checksAllowedToFail"
  | "disableBypassMergeFor"
  | "forcePushWarningRepositoryPatterns"
  | "ignoredRepositories"
  | "restrictAutoMergeTo"
  | "titleTicket.excludedRepositories"
  | "titleTicket.noTicketMarkers"
  | "trustedApprovalApps";

interface StringListFieldProps extends ControlProps {
  name: StringListName;
  label: string;
  details?: string;
  addLabel: string;
  placeholder: string;
  requiredMessage: string;
}

function StringListField({
  control,
  name,
  label,
  details,
  addLabel,
  placeholder,
  requiredMessage,
}: StringListFieldProps): ReactNode {
  return (
    <FormFieldArray
      control={control}
      name={name}
      label={label}
      details={details}
      emptyValue=""
      addLabel={addLabel}
      render={({ name: itemName, label: itemLabel }) => (
        <ListItemTextField
          control={control}
          name={itemName}
          label={itemLabel}
          requiredMessage={requiredMessage}
          placeholder={placeholder}
        />
      )}
    />
  );
}

interface PatternsFieldProps extends ControlProps {
  name: StringListName;
  label: string;
  placeholder: string;
}

/** name patterns, explained where they are written */
function PatternsField({
  control,
  name,
  label,
  placeholder,
}: PatternsFieldProps): ReactNode {
  return (
    <StringListField
      control={control}
      name={name}
      label={label}
      details={optionDocs.namePattern}
      addLabel="Add a pattern"
      placeholder={placeholder}
      requiredMessage="Write the pattern."
    />
  );
}

interface LoginsFieldProps extends ControlProps {
  name: StringListName;
  label: string;
  placeholder: string;
}

function LoginsField({
  control,
  name,
  label,
  placeholder,
}: LoginsFieldProps): ReactNode {
  return (
    <StringListField
      control={control}
      name={name}
      label={label}
      details="GitHub logins. The account is kept by its id: a later rename keeps it."
      addLabel="Add an account"
      placeholder={placeholder}
      requiredMessage="Write the login."
    />
  );
}

interface DescriptionProps {
  children: string;
}

function Description({ children }: DescriptionProps): ReactNode {
  return <Text className="text-sm text-muted">{children}</Text>;
}

export function IgnoredRepositoriesFields({
  control,
}: ControlProps): ReactNode {
  return (
    <View className="gap-sm">
      <Description>
        {optionDocs.options.ignoredRepositories.description}
      </Description>
      <PatternsField
        control={control}
        name="ignoredRepositories"
        label={optionDocs.options.ignoredRepositories.title}
        placeholder="infra-*"
      />
    </View>
  );
}

function RestrictAutoMergeToField({ control }: ControlProps): ReactNode {
  const enabled = useWatch({ control, name: "restrictAutoMergeToEnabled" });
  if (!enabled) return null;
  return (
    <LoginsField
      control={control}
      name="restrictAutoMergeTo"
      label="Approvers"
      placeholder="octocat"
    />
  );
}

export function AutomergeFields({ control }: ControlProps): ReactNode {
  return (
    <View className="gap-m">
      <View className="gap-xxs">
        <CheckboxField
          control={control}
          name="disableAutoMerge"
          label={optionDocs.options.disableAutoMerge.title}
        />
        <Description>
          {optionDocs.options.disableAutoMerge.description}
        </Description>
      </View>
      <View className="gap-xxs">
        <CheckboxField
          control={control}
          name="restrictAutoMergeToEnabled"
          label={optionDocs.options.restrictAutoMergeTo.title}
        />
        <Description>
          {optionDocs.options.restrictAutoMergeTo.description}
        </Description>
        <RestrictAutoMergeToField control={control} />
      </View>
      <View className="gap-xxs">
        <CheckboxField
          control={control}
          name="autoMergeRenovateWithSkipCi"
          label={optionDocs.options.autoMergeRenovateWithSkipCi.title}
        />
        <Description>
          {optionDocs.options.autoMergeRenovateWithSkipCi.description}
        </Description>
      </View>
      <View className="gap-xxs">
        <CheckboxField
          control={control}
          name="onlyEnforceProgressWhenAutomergeEnabled"
          label={
            optionDocs.options.onlyEnforceProgressWhenAutomergeEnabled.title
          }
        />
        <Description>
          {
            optionDocs.options.onlyEnforceProgressWhenAutomergeEnabled
              .description
          }
        </Description>
      </View>
      <View className="gap-xxs">
        <Description>
          {optionDocs.options.disableBypassMergeFor.description}
        </Description>
        <PatternsField
          control={control}
          name="disableBypassMergeFor"
          label={optionDocs.options.disableBypassMergeFor.title}
          placeholder="shared-*"
        />
      </View>
    </View>
  );
}

function ForcePushWarningRepositoriesField({
  control,
}: ControlProps): ReactNode {
  const repositories = useWatch({
    control,
    name: "forcePushWarningRepositories",
  });
  if (repositories !== "matching") return null;
  return (
    <PatternsField
      control={control}
      name="forcePushWarningRepositoryPatterns"
      label={optionDocs.warnOnForcePushAfterReviewStarted.repositories.title}
      placeholder="kitt"
    />
  );
}

function ForcePushWarningFields({ control }: ControlProps): ReactNode {
  const enabled = useWatch({ control, name: "forcePushWarningEnabled" });
  if (!enabled) return null;
  return (
    <>
      <FormField
        control={control}
        name="forcePushWarningMessage"
        label={optionDocs.warnOnForcePushAfterReviewStarted.message.title}
        validate={(message: string) =>
          message.trim() ? undefined : "Write the message."
        }
        render={({ field, labelId, describedBy, invalid }) => (
          <InputText
            ref={field.ref}
            multiline
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            invalid={invalid}
            value={field.value}
            placeholder="Force-pushing after the review started is a bad practice"
            onChangeText={field.onChange}
            onBlur={field.onBlur}
          />
        )}
      />
      <FormField
        control={control}
        name="forcePushWarningRepositories"
        label="In"
        render={({ field, labelId }) => (
          <RadioGroup
            aria-labelledby={labelId}
            value={field.value}
            onValueChange={field.onChange}
          >
            <Radio value="all" label="Every repository" />
            <Radio value="matching" label="The repositories with these names" />
          </RadioGroup>
        )}
      />
      <ForcePushWarningRepositoriesField control={control} />
    </>
  );
}

export function ReviewsFields({ control }: ControlProps): ReactNode {
  return (
    <View className="gap-m">
      <View className="gap-xxs">
        <Description>
          {optionDocs.options.autoReviewers.description}
        </Description>
        <LoginsField
          control={control}
          name="autoReviewers"
          label={optionDocs.options.autoReviewers.title}
          placeholder="octocat"
        />
      </View>
      <View className="gap-xs">
        <CheckboxField
          control={control}
          name="forcePushWarningEnabled"
          label={optionDocs.options.warnOnForcePushAfterReviewStarted.title}
        />
        <Description>
          {optionDocs.options.warnOnForcePushAfterReviewStarted.description}
        </Description>
        <ForcePushWarningFields control={control} />
      </View>
    </View>
  );
}

export function ChecksFields({ control }: ControlProps): ReactNode {
  return (
    <View className="gap-sm">
      <Description>
        {optionDocs.options.checksAllowedToFail.description}
      </Description>
      <PatternsField
        control={control}
        name="checksAllowedToFail"
        label={optionDocs.options.checksAllowedToFail.title}
        placeholder="codecov/*"
      />
    </View>
  );
}

export function BotsFields({ control }: ControlProps): ReactNode {
  return (
    <View className="gap-m">
      <View className="gap-xxs">
        <Description>{optionDocs.options.botUsers.description}</Description>
        <LoginsField
          control={control}
          name="botUsers"
          label={optionDocs.options.botUsers.title}
          placeholder="my-machine-user"
        />
      </View>
      <View className="gap-xxs">
        <Description>
          {optionDocs.options.trustedApprovalApps.description}
        </Description>
        <LoginsField
          control={control}
          name="trustedApprovalApps"
          label={optionDocs.options.trustedApprovalApps.title}
          placeholder="my-app[bot]"
        />
      </View>
    </View>
  );
}

export function ExperimentalFeaturesFields({
  control,
}: ControlProps): ReactNode {
  return (
    <View className="gap-m">
      <View className="gap-xxs">
        <CheckboxField
          control={control}
          name="experimentalFeatures.conventionalCommitBangBreakingChange"
          label={
            optionDocs.experimentalFeatures.conventionalCommitBangBreakingChange
              .title
          }
        />
        <Description>
          {
            optionDocs.experimentalFeatures.conventionalCommitBangBreakingChange
              .description
          }
        </Description>
      </View>
      <View className="gap-xxs">
        <CheckboxField
          control={control}
          name="experimentalFeatures.autoCloseAbandonedPrs"
          label={optionDocs.experimentalFeatures.autoCloseAbandonedPrs.title}
        />
        <Description>
          {optionDocs.experimentalFeatures.autoCloseAbandonedPrs.description}
        </Description>
      </View>
    </View>
  );
}

export function DefaultDmSettingsFields({ control }: ControlProps): ReactNode {
  return (
    <View className="gap-sm">
      <Description>
        {optionDocs.options.defaultDmSettings.description}
      </Description>
      {dmMessageCategories.map((category) => (
        <CheckboxField
          key={category}
          control={control}
          name={`defaultDmSettings.${category}`}
          label={dmMessageLabels[category]}
        />
      ))}
    </View>
  );
}

type TextFieldName =
  | "allowedBaseBranchesHelpUrl"
  | `titleTicket.links.${number}.keyPrefix`
  | `titleTicket.links.${number}.url`
  | "titleTicket.exampleKey"
  | "titleTicket.noun"
  | "titleTicket.statusName"
  | "titleTicket.toolName";

interface TextFieldProps extends ControlProps {
  name: TextFieldName;
  label: string;
  placeholder: string;
  required?: boolean;
}

function TextField({
  control,
  name,
  label,
  placeholder,
  required = true,
}: TextFieldProps): ReactNode {
  return (
    <FormField
      control={control}
      name={name}
      label={label}
      validate={(value: string) =>
        required && !value.trim()
          ? `Write the ${label.toLowerCase()}.`
          : undefined
      }
      render={({ field, labelId, describedBy, invalid }) => (
        <InputText
          ref={field.ref}
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          invalid={invalid}
          value={field.value}
          placeholder={placeholder}
          onChangeText={field.onChange}
          onBlur={field.onBlur}
        />
      )}
    />
  );
}

function TitleTicketFields({ control }: ControlProps): ReactNode {
  const enabled = useWatch({ control, name: "titleTicketEnabled" });
  if (!enabled) return null;
  return (
    <>
      <View className="gap-sm md:flex-row">
        <View className="flex-1">
          <TextField
            control={control}
            name="titleTicket.toolName"
            label={optionDocs.titleTicket.toolName.title}
            placeholder="Jira"
          />
        </View>
        <View className="flex-1">
          <TextField
            control={control}
            name="titleTicket.noun"
            label={optionDocs.titleTicket.noun.title}
            placeholder="issue"
          />
        </View>
      </View>
      <View className="gap-sm md:flex-row">
        <View className="flex-1">
          <TextField
            control={control}
            name="titleTicket.exampleKey"
            label={optionDocs.titleTicket.exampleKey.title}
            placeholder="PROJ-0000"
          />
        </View>
        <View className="flex-1">
          <TextField
            control={control}
            name="titleTicket.statusName"
            label={optionDocs.titleTicket.statusName.title}
            placeholder="jira-issue"
          />
        </View>
      </View>
      <StringListField
        control={control}
        name="titleTicket.noTicketMarkers"
        label={optionDocs.titleTicket.noTicketMarkers.title}
        details="Written at the end of the title instead of a key."
        addLabel="Add a marker"
        placeholder="[no ticket]"
        requiredMessage="Write the marker."
      />
      <FormFieldArray
        control={control}
        name="titleTicket.links"
        label={optionDocs.titleTicket.links.title}
        details={optionDocs.titleTicket.links.description}
        emptyValue={emptyTicketLink}
        addLabel="Add a link"
        render={({ name, label }) => (
          <View role="group" aria-label={label} className="gap-sm md:flex-row">
            <View className="md:w-[140px]">
              <TextField
                control={control}
                name={`${name}.keyPrefix`}
                label={optionDocs.ticketLink.keyPrefix.title}
                placeholder="PROJ-"
                required={false}
              />
            </View>
            <View className="flex-1">
              <TextField
                control={control}
                name={`${name}.url`}
                label={optionDocs.ticketLink.url.title}
                placeholder="https://example.atlassian.net/browse/{key}"
              />
            </View>
          </View>
        )}
      />
      <PatternsField
        control={control}
        name="titleTicket.excludedRepositories"
        label={optionDocs.titleTicket.excludedRepositories.title}
        placeholder="sandbox-*"
      />
    </>
  );
}

function AllowedBaseBranchesFields({ control }: ControlProps): ReactNode {
  const enabled = useWatch({ control, name: "allowedBaseBranchesEnabled" });
  if (!enabled) return null;
  return (
    <>
      <PatternsField
        control={control}
        name="allowedBaseBranchPatterns"
        label={optionDocs.allowedBaseBranches.patterns.title}
        placeholder="main"
      />
      <TextField
        control={control}
        name="allowedBaseBranchesHelpUrl"
        label={optionDocs.allowedBaseBranches.helpUrl.title}
        placeholder="https://example.com/why-target-main"
        required={false}
      />
    </>
  );
}

export function PrLintFields({ control }: ControlProps): ReactNode {
  return (
    <View className="gap-m">
      <View className="gap-xs">
        <CheckboxField
          control={control}
          name="titleTicketEnabled"
          label={optionDocs.options.titleTicket.title}
        />
        <Description>{optionDocs.options.titleTicket.description}</Description>
        <TitleTicketFields control={control} />
      </View>
      <View className="gap-xxs">
        <CheckboxField
          control={control}
          name="requireDescription"
          label={optionDocs.options.requireDescription.title}
        />
        <Description>
          {optionDocs.options.requireDescription.description}
        </Description>
      </View>
      <View className="gap-xxs">
        <CheckboxField
          control={control}
          name="suggestBranchName"
          label={optionDocs.options.suggestBranchName.title}
        />
        <Description>
          {optionDocs.options.suggestBranchName.description}
        </Description>
      </View>
      <View className="gap-xs">
        <CheckboxField
          control={control}
          name="allowedBaseBranchesEnabled"
          label={optionDocs.options.allowedBaseBranches.title}
        />
        <Description>
          {optionDocs.options.allowedBaseBranches.description}
        </Description>
        <AllowedBaseBranchesFields control={control} />
      </View>
    </View>
  );
}
