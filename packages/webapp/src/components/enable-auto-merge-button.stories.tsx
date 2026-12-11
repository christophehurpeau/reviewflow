import type { Meta, StoryObj } from "@storybook/react-native";
import { PressableListItem, Text, View } from "alouette";
import { fn } from "storybook/test";
import { EnableAutoMergeButton } from "#/components/enable-auto-merge-button.tsx";
import { Story } from "#storybook/Story.tsx";

const succeeds = (): Promise<void> => Promise.resolve();

const fails = (): Promise<void> =>
  Promise.reject(new Error("Your github authorization expired, sign in again"));

const meta = {
  component: EnableAutoMergeButton,
  parameters: {
    componentSubtitle:
      "Has github merge the pull request in the user's name once nothing blocks",
  },
  args: {
    onEnableAutoMerge: succeeds,
  },
} satisfies Meta<typeof EnableAutoMergeButton>;

export default meta;

export const PreviewStory: StoryObj<typeof EnableAutoMergeButton> = {
  name: "EnableAutoMergeButton Preview",
};

export const VariantsStory: StoryObj<typeof EnableAutoMergeButton> = {
  name: "EnableAutoMergeButton Variants",
  render: () => (
    <Story>
      <Story.Section title="press succeeds">
        <EnableAutoMergeButton onEnableAutoMerge={succeeds} />
      </Story.Section>

      <Story.Section title="press fails, with the reason">
        <EnableAutoMergeButton onEnableAutoMerge={fails} />
      </Story.Section>

      {/* the row press must not fire, and the failure message stays flat */}
      <Story.Section title="inside the row it acts on">
        <View role="list">
          <PressableListItem
            role="listitem"
            actions={<EnableAutoMergeButton onEnableAutoMerge={fails} />}
            onPress={fn()}
          >
            <Text className="font-body-bold">Rename a repository</Text>
          </PressableListItem>
        </View>
      </Story.Section>
    </Story>
  ),
};
