import type { Meta, StoryObj } from "@storybook/react-native";
import { LabelPill } from "#/components/label-pill.tsx";
import { Story } from "#storybook/Story.tsx";

const meta = {
  component: LabelPill,
  parameters: { componentSubtitle: "A GitHub label in its colour" },
  args: { name: ":vertical_traffic_light: automerge", color: "#238636" },
} satisfies Meta<typeof LabelPill>;

export default meta;

export const PreviewStory: StoryObj<typeof meta> = {
  name: "LabelPill Preview",
};

export const VariantsStory: StoryObj<typeof meta> = {
  name: "LabelPill Variants",
  render: () => (
    <Story>
      <Story.Section title="dark colour">
        <LabelPill name="bug" color="#d44148" />
      </Story.Section>
      <Story.Section title="light colour, without #">
        <LabelPill name="question" color="f8f8f8" />
      </Story.Section>
      <Story.Section title="emoji shortcode">
        <LabelPill name=":warning: Breaking Changes" color="#9e6a03" />
      </Story.Section>
      <Story.Section title="unreadable colour">
        <LabelPill name="invalid" color="red" />
      </Story.Section>
    </Story>
  ),
};
