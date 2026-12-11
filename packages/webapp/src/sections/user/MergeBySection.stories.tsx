import type { Meta, StoryObj } from "@storybook/react-native";
import { fn } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { MergeBySection } from "./MergeBySection.tsx";

const onSetMergeBy = fn(() => Promise.resolve());

const meta = {
  component: MergeBySection,
  parameters: {
    componentSubtitle:
      "Lets the user choose whether reviewflow may merge in their place",
  },
  args: {
    mergeBy: undefined,
    onSetMergeBy,
  },
} satisfies Meta<typeof MergeBySection>;

export default meta;

export const PreviewStory: StoryObj<typeof meta> = {
  name: "MergeBySection Preview",
};

export const VariantsStory: StoryObj<typeof meta> = {
  name: "MergeBySection Variants",
  render: () => (
    <Story>
      <Story.Section title="not chosen: the default">
        <MergeBySection mergeBy={undefined} onSetMergeBy={onSetMergeBy} />
      </Story.Section>
      <Story.Section title="reviewflow can merge">
        <MergeBySection mergeBy="reviewflow" onSetMergeBy={onSetMergeBy} />
      </Story.Section>
      <Story.Section title="always merged by the user">
        <MergeBySection mergeBy="self" onSetMergeBy={onSetMergeBy} />
      </Story.Section>
    </Story>
  ),
};
