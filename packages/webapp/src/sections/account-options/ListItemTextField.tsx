import { InputText, Text, View } from "alouette";
import { type ReactNode, useId } from "react";
import type { Control, FieldPathByValue } from "react-hook-form";
import { useController } from "react-hook-form";
import type { AccountOptionsFormValues } from "./accountOptionsForm.ts";

interface ListItemTextFieldProps {
  control: Control<AccountOptionsFormValues>;
  name: FieldPathByValue<AccountOptionsFormValues, string>;
  /** the item's accessible name, from FormFieldArray's render params */
  label: string;
  requiredMessage: string;
  placeholder: string;
}

/**
 * An item of a FormFieldArray of plain strings: the list's own label already
 * names it, so the input shows without a "Labels 1" heading above it.
 */
export function ListItemTextField({
  control,
  name,
  label,
  requiredMessage,
  placeholder,
}: ListItemTextFieldProps): ReactNode {
  const { field, fieldState } = useController({
    control,
    name,
    rules: { required: requiredMessage },
  });
  const errorId = useId();
  const error = fieldState.error?.message;

  return (
    <View className="gap-xxs">
      <InputText
        ref={field.ref}
        aria-required
        value={field.value}
        aria-label={label}
        aria-describedby={error ? errorId : undefined}
        invalid={Boolean(error)}
        placeholder={placeholder}
        onChangeText={field.onChange}
        onBlur={field.onBlur}
      />
      {error ? (
        <Text
          nativeID={errorId}
          role="alert"
          accent="danger"
          className="px-m text-sm text-accent"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}
