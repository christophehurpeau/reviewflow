import type { Meta, StoryObj } from "@storybook/react-native";
import { PressableListItem, Text, View } from "alouette";
import { expect, fn, userEvent, within } from "storybook/test";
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
    skipCi: null,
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
        <EnableAutoMergeButton skipCi={null} onEnableAutoMerge={succeeds} />
      </Story.Section>

      <Story.Section title="[skip ci] can be picked">
        <EnableAutoMergeButton
          skipCi="available"
          onEnableAutoMerge={succeeds}
        />
      </Story.Section>

      <Story.Section title="the pull request asks for [skip ci] already">
        <EnableAutoMergeButton skipCi="on" onEnableAutoMerge={succeeds} />
      </Story.Section>

      <Story.Section title="press fails, with the reason">
        <EnableAutoMergeButton skipCi={null} onEnableAutoMerge={fails} />
      </Story.Section>

      {/* the row press must not fire, and the failure message stays flat */}
      <Story.Section title="inside the row it acts on">
        <View role="list">
          <PressableListItem
            role="listitem"
            actions={
              <EnableAutoMergeButton skipCi={null} onEnableAutoMerge={fails} />
            }
            onPress={fn()}
          >
            <Text className="font-body-bold">Rename a repository</Text>
          </PressableListItem>
        </View>
      </Story.Section>
    </Story>
  ),
};

const onEnableAutoMerge = fn(() => Promise.resolve());
const onRowPress = fn();

export const SkipCiInRowStory: StoryObj<typeof EnableAutoMergeButton> = {
  name: "EnableAutoMergeButton picking [skip ci] in a row",
  render: () => (
    <Story>
      <Story.Section title="inside the row it acts on, with the choice">
        <View role="list">
          <PressableListItem
            role="listitem"
            actions={
              <EnableAutoMergeButton
                skipCi="available"
                onEnableAutoMerge={onEnableAutoMerge}
              />
            }
            onPress={onRowPress}
          >
            <Text className="font-body-bold">Rename a repository</Text>
          </PressableListItem>
        </View>
      </Story.Section>
    </Story>
  ),
  play: async ({ canvasElement }) => {
    onEnableAutoMerge.mockClear();
    onRowPress.mockClear();
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Auto-merge commit message" }),
    );
    await userEvent.click(
      await page.findByRole("menuitemradio", {
        name: /Enable auto-merge \[skip ci\]/,
      }),
    );
    await expect(onEnableAutoMerge).not.toHaveBeenCalled();
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Enable auto-merge [skip ci]",
      }),
    );
    await expect(onEnableAutoMerge).toHaveBeenCalledWith({ withSkipCi: true });
    await expect(onRowPress).not.toHaveBeenCalled();
  },
};
