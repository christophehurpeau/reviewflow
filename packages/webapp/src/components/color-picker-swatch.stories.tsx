import type { Meta, StoryObj } from "@storybook/react-native";
import { fn } from "storybook/test";
import { ColorPickerSwatch } from "#/components/color-picker-swatch.tsx";
import { Story } from "#storybook/Story.tsx";

const meta = {
  component: ColorPickerSwatch,
  parameters: {
    componentSubtitle:
      "The browser's colour picker on web, a preview of the colour on native",
  },
  args: { color: "#238636", label: "Pick the color", onChange: fn() },
} satisfies Meta<typeof ColorPickerSwatch>;

export default meta;

export const PreviewStory: StoryObj<typeof meta> = {
  name: "ColorPickerSwatch Preview",
};

export const VariantsStory: StoryObj<typeof meta> = {
  name: "ColorPickerSwatch Variants",
  render: (args) => (
    <Story>
      <Story.Section title="a colour">
        <ColorPickerSwatch {...args} color="#d44148" />
      </Story.Section>
      <Story.Section title="uppercase">
        <ColorPickerSwatch {...args} color="#A5D6FF" />
      </Story.Section>
      <Story.Section title="still being typed">
        <ColorPickerSwatch {...args} color="#a5d" />
      </Story.Section>
    </Story>
  ),
};
