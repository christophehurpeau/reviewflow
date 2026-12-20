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
import {
  autoCloseAbandonedPrsDescription,
  autoMergeRenovateWithSkipCiDescription,
  autoReviewersDescription,
  botUsersDescription,
  checksAllowedToFailDescription,
  conventionalCommitBangDescription,
  defaultDmSettingsDescription,
  disableAutoMergeDescription,
  disableBypassMergeForDescription,
  forcePushWarningDescription,
  ignoredRepositoriesDescription,
  namePatternDescription,
  onlyEnforceProgressDescription,
  restrictAutoMergeToDescription,
  trustedApprovalAppsDescription,
} from "./optionDescriptions.ts";

type StringListName =
  | "autoReviewers"
  | "botUsers"
  | "checksAllowedToFail"
  | "disableBypassMergeFor"
  | "forcePushWarningRepositoryPatterns"
  | "ignoredRepositories"
  | "restrictAutoMergeTo"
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
      details={namePatternDescription}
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
      <Description>{ignoredRepositoriesDescription}</Description>
      <PatternsField
        control={control}
        name="ignoredRepositories"
        label="Ignored repositories"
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
          label="Turn automerge off"
        />
        <Description>{disableAutoMergeDescription}</Description>
      </View>
      <View className="gap-xxs">
        <CheckboxField
          control={control}
          name="restrictAutoMergeToEnabled"
          label="Wait for the approval of some accounts"
        />
        <Description>{restrictAutoMergeToDescription}</Description>
        <RestrictAutoMergeToField control={control} />
      </View>
      <View className="gap-xxs">
        <CheckboxField
          control={control}
          name="autoMergeRenovateWithSkipCi"
          label="Skip the CI of renovate's automerge"
        />
        <Description>{autoMergeRenovateWithSkipCiDescription}</Description>
      </View>
      <View className="gap-xxs">
        <CheckboxField
          control={control}
          name="onlyEnforceProgressWhenAutomergeEnabled"
          label="Enforce the progress only while automerge is on"
        />
        <Description>{onlyEnforceProgressDescription}</Description>
      </View>
      <View className="gap-xxs">
        <Description>{disableBypassMergeForDescription}</Description>
        <PatternsField
          control={control}
          name="disableBypassMergeFor"
          label="Repositories without bypass"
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
      label="Repositories warned"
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
        label="Message"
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
        <Description>{autoReviewersDescription}</Description>
        <LoginsField
          control={control}
          name="autoReviewers"
          label="Reviewers"
          placeholder="octocat"
        />
      </View>
      <View className="gap-xs">
        <CheckboxField
          control={control}
          name="forcePushWarningEnabled"
          label="Warn on a force-push after the review started"
        />
        <Description>{forcePushWarningDescription}</Description>
        <ForcePushWarningFields control={control} />
      </View>
    </View>
  );
}

export function ChecksFields({ control }: ControlProps): ReactNode {
  return (
    <View className="gap-sm">
      <Description>{checksAllowedToFailDescription}</Description>
      <PatternsField
        control={control}
        name="checksAllowedToFail"
        label="Checks allowed to fail"
        placeholder="codecov/*"
      />
    </View>
  );
}

export function BotsFields({ control }: ControlProps): ReactNode {
  return (
    <View className="gap-m">
      <View className="gap-xxs">
        <Description>{botUsersDescription}</Description>
        <LoginsField
          control={control}
          name="botUsers"
          label="Bot accounts"
          placeholder="my-machine-user"
        />
      </View>
      <View className="gap-xxs">
        <Description>{trustedApprovalAppsDescription}</Description>
        <LoginsField
          control={control}
          name="trustedApprovalApps"
          label="Trusted approval apps"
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
          label="Mark breaking changes in conventional commit titles"
        />
        <Description>{conventionalCommitBangDescription}</Description>
      </View>
      <View className="gap-xxs">
        <CheckboxField
          control={control}
          name="experimentalFeatures.autoCloseAbandonedPrs"
          label="Close abandoned renovate pull requests"
        />
        <Description>{autoCloseAbandonedPrsDescription}</Description>
      </View>
    </View>
  );
}

export function DefaultDmSettingsFields({ control }: ControlProps): ReactNode {
  return (
    <View className="gap-sm">
      <Description>{defaultDmSettingsDescription}</Description>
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
