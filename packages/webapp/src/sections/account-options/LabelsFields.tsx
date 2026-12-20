import type { LabelRole } from "@reviewflow/modules";
import {
  LABEL_DEFINITION_DESCRIPTION_MAX_LENGTH,
  LABEL_NAME_MAX_LENGTH,
  labelRoles,
} from "@reviewflow/modules";
import {
  Box,
  Checkbox,
  FormField,
  FormFieldArray,
  InputText,
  Text,
  View,
} from "alouette";
import type { ReactNode } from "react";
import type { Control } from "react-hook-form";
import { Controller, useWatch } from "react-hook-form";
import { ColorPickerSwatch } from "#/components/color-picker-swatch.tsx";
import { LabelPill } from "#/components/label-pill.tsx";
import { ListItemTextField } from "./ListItemTextField.tsx";
import type { AccountOptionsFormValues } from "./accountOptionsForm.ts";
import { emptyLabel } from "./accountOptionsForm.ts";
import { labelRoleDescription, labelRoleTitle } from "./labelRoleTexts.ts";
import { optionDocs } from "./optionDescriptions.ts";

type FormControl = Control<AccountOptionsFormValues>;

const COLOR_REGEXP = /^#[\da-f]{6}$/i;

const validateName = (name: string): string | undefined => {
  if (!name.trim()) return "Name the label.";
  return name.trim().length > LABEL_NAME_MAX_LENGTH
    ? `At most ${LABEL_NAME_MAX_LENGTH} characters.`
    : undefined;
};

const validateColor = (color: string): string | undefined =>
  COLOR_REGEXP.test(color.trim()) ? undefined : "Write a color as #rrggbb.";

const validateDescription = (description: string): string | undefined =>
  description.trim().length > LABEL_DEFINITION_DESCRIPTION_MAX_LENGTH
    ? `At most ${LABEL_DEFINITION_DESCRIPTION_MAX_LENGTH} characters.`
    : undefined;

type LabelPath = `extraLabels.${number}` | `labelRoles.${LabelRole}`;

interface LabelDefinitionFieldsProps {
  control: FormControl;
  /** the label's path prefix in the form */
  name: LabelPath;
  namePlaceholder: string;
}

function LabelPreview({
  control,
  name,
}: Omit<LabelDefinitionFieldsProps, "namePlaceholder">): ReactNode {
  const label = useWatch({ control, name });
  if (!label.name.trim()) return null;
  return <LabelPill name={label.name} color={label.color} />;
}

function LabelDefinitionFields({
  control,
  name,
  namePlaceholder,
}: LabelDefinitionFieldsProps): ReactNode {
  return (
    <View className="gap-sm">
      <View className="gap-sm md:flex-row">
        <View className="flex-1">
          <FormField
            control={control}
            name={`${name}.name`}
            label={optionDocs.labelDefinition.name.title}
            validate={validateName}
            render={({ field, labelId, describedBy, invalid }) => (
              <InputText
                ref={field.ref}
                aria-labelledby={labelId}
                aria-describedby={describedBy}
                invalid={invalid}
                value={field.value}
                placeholder={namePlaceholder}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
              />
            )}
          />
        </View>
        <View className="md:w-[140px]">
          <FormField
            control={control}
            name={`${name}.color`}
            label={optionDocs.labelDefinition.color.title}
            validate={validateColor}
            render={({ field, labelId, describedBy, invalid }) => (
              <InputText
                ref={field.ref}
                aria-labelledby={labelId}
                aria-describedby={describedBy}
                invalid={invalid}
                value={field.value}
                placeholder="#238636"
                startSlot={
                  <ColorPickerSwatch
                    color={field.value}
                    label="Pick the color"
                    onChange={field.onChange}
                  />
                }
                onChangeText={field.onChange}
                onBlur={field.onBlur}
              />
            )}
          />
        </View>
      </View>
      <FormField
        control={control}
        name={`${name}.description`}
        label="Description (optional)"
        validate={validateDescription}
        render={({ field, labelId, describedBy, invalid }) => (
          <InputText
            ref={field.ref}
            aria-labelledby={labelId}
            aria-describedby={describedBy}
            invalid={invalid}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
          />
        )}
      />
      <LabelPreview control={control} name={name} />
    </View>
  );
}

interface LabelRoleFieldsProps {
  control: FormControl;
  role: LabelRole;
}

function LabelRoleFields({ control, role }: LabelRoleFieldsProps): ReactNode {
  const enabled = useWatch({ control, name: `labelRoles.${role}.enabled` });
  const title = labelRoleTitle(role);

  return (
    <Box
      role="group"
      aria-label={title}
      className="lowered gap-sm rounded-md p-m"
    >
      <Controller
        control={control}
        name={`labelRoles.${role}.enabled`}
        render={({ field }) => (
          <Checkbox
            label={title}
            checked={field.value}
            onValueChange={field.onChange}
          />
        )}
      />
      <Text className="text-sm text-muted">{labelRoleDescription(role)}</Text>
      {enabled ? (
        <LabelDefinitionFields
          control={control}
          name={`labelRoles.${role}`}
          namePlaceholder={role}
        />
      ) : null}
    </Box>
  );
}

interface LabelsFieldsProps {
  control: FormControl;
}

export function LabelsFields({ control }: LabelsFieldsProps): ReactNode {
  return (
    <View className="gap-l">
      <Text className="text-sm text-muted">
        {optionDocs.options.labels.description}
      </Text>
      <View className="gap-sm">
        <Text className="font-body-bold">Roles</Text>
        {labelRoles.map((role) => (
          <LabelRoleFields key={role} control={control} role={role} />
        ))}
      </View>
      <FormFieldArray
        control={control}
        name="extraLabels"
        label="Other labels"
        details={optionDocs.labels.extra.description}
        emptyValue={emptyLabel}
        addLabel="Add a label"
        render={({ name, label }) => (
          <Box
            role="group"
            aria-label={label}
            className="lowered rounded-md p-m"
          >
            <LabelDefinitionFields
              control={control}
              name={name}
              namePlaceholder="bug"
            />
          </Box>
        )}
      />
      <FormFieldArray
        control={control}
        name="labelsToRemove"
        label={optionDocs.labels.toRemove.title}
        details={optionDocs.labels.toRemove.description}
        emptyValue=""
        addLabel="Add a label to remove"
        render={({ name, label }) => (
          <ListItemTextField
            control={control}
            name={name}
            label={label}
            requiredMessage="Name the label."
            placeholder="wontfix"
          />
        )}
      />
    </View>
  );
}
