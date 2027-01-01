import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "alouette";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { DesktopUpdateAction } from "./DesktopUpdateButton.tsx";

const meta = {
  component: DesktopUpdateAction,
  parameters: {
    componentSubtitle: "The header's button for an update of the desktop app",
  },
  args: {
    update: { kind: "ready", version: "8.9.0" },
    onApply: fn(() => Promise.resolve()),
  },
} satisfies Meta<typeof DesktopUpdateAction>;

export default meta;

type DesktopUpdateStory = StoryObj<typeof DesktopUpdateAction>;

export const PreviewStory: DesktopUpdateStory = {
  name: "DesktopUpdateAction Preview",
};

export const VariantsStory: DesktopUpdateStory = {
  name: "DesktopUpdateAction Variants",
  render: ({ onApply }) => (
    <Story>
      <Story.Section title="ready">
        <View className="flex-row">
          <DesktopUpdateAction
            update={{ kind: "ready", version: "8.9.0" }}
            onApply={onApply}
          />
        </View>
      </Story.Section>
      <Story.Section title="download">
        <View className="flex-row">
          <DesktopUpdateAction
            update={{ kind: "download", version: "8.9.0" }}
            onApply={onApply}
          />
        </View>
      </Story.Section>
    </Story>
  ),
};

/** a dialog fades in: wait for its text to show */
const shown = async (text: RegExp | string): Promise<void> => {
  const element = await screen.findByText(text);
  await waitFor(() => expect(element).toBeVisible());
};

/** one of the two buttons is displayed, by the width */
const press = async (name: string): Promise<void> => {
  const [button] = await screen.findAllByRole("button", { name });
  if (button === undefined) throw new Error(`no button ${name}`);
  await userEvent.click(button);
};

export const ConfirmingStory: DesktopUpdateStory = {
  name: "DesktopUpdateAction Confirming",
  play: async ({ args }) => {
    await press("Restart to update");
    await shown(/File edits you have not saved are lost/);
    await expect(args.onApply).not.toHaveBeenCalled();
  },
};

export const RestartFailedStory: DesktopUpdateStory = {
  name: "DesktopUpdateAction Restart failed",
  args: {
    onApply: fn(() => Promise.reject(new Error("the update file is gone"))),
  },
  play: async () => {
    await press("Restart to update");
    await press("Restart");
    await shown("the update file is gone");
  },
};

export const DownloadFailedStory: DesktopUpdateStory = {
  name: "DesktopUpdateAction Download failed",
  args: {
    update: { kind: "download", version: "8.9.0" },
    onApply: fn(() => Promise.reject(new Error("no browser could be opened"))),
  },
  play: async () => {
    await press("Download 8.9.0");
    await shown("no browser could be opened");
  },
};
