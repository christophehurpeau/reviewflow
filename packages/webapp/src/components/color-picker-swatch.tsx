import { View } from "alouette";
import type { ReactNode } from "react";
import { Platform } from "react-native";

const COLOR_REGEXP = /^#[\da-f]{6}$/i;

export interface ColorPickerSwatchProps {
  /** `#rrggbb`; anything else is shown as no colour */
  color: string;
  /** the picker's accessible name */
  label: string;
  onChange: (color: string) => void;
}

/**
 * The browser's own colour picker, drawn as a swatch: a DOM `input`, since
 * react-native-web's TextInput has no `type`. It only reads `#rrggbb`: a
 * colour still being typed shows as black.
 */
function BrowserColorPicker({
  color,
  label,
  onChange,
}: ColorPickerSwatchProps): ReactNode {
  return (
    <input
      type="color"
      aria-label={label}
      className="size-[20px] cursor-pointer appearance-none rounded-full border-0 bg-transparent p-0 [&::-moz-color-swatch]:rounded-full [&::-moz-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0"
      value={COLOR_REGEXP.test(color) ? color.toLowerCase() : "#000000"}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  );
}

/**
 * Native has no colour picker: the swatch previews the colour typed in the
 * field. The colour is data, so it is set through `style`.
 */
function ColorSwatch({
  color,
}: Pick<ColorPickerSwatchProps, "color">): ReactNode {
  return (
    <View
      className="size-[20px] rounded-full border border-muted"
      style={COLOR_REGEXP.test(color) ? { backgroundColor: color } : undefined}
    />
  );
}

/** for the `startSlot` of the field holding the colour */
export function ColorPickerSwatch(props: ColorPickerSwatchProps): ReactNode {
  if (Platform.OS === "web") return <BrowserColorPicker {...props} />;
  return <ColorSwatch color={props.color} />;
}
