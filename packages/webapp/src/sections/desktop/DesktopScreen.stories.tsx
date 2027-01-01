import type { Meta, StoryObj } from "@storybook/react-native";
import { ScreenScrollView } from "alouette";
import type { ReactElement } from "react";
import { fn } from "storybook/test";
import { DesktopScreen } from "./DesktopScreen.tsx";

const meta = {
  component: DesktopScreen,
  parameters: {
    componentSubtitle: "Public page of the desktop app, and its downloads",
  },
  decorators: [
    (RenderedStory): ReactElement => (
      <ScreenScrollView className="bg-screen">
        <RenderedStory />
      </ScreenScrollView>
    ),
  ],
  args: { system: "mac", onCopyLink: fn(() => Promise.resolve()) },
} satisfies Meta<typeof DesktopScreen>;

export default meta;

type StoryType = StoryObj<typeof DesktopScreen>;

export const MacStory: StoryType = { name: "DesktopScreen macOS" };

export const WindowsStory: StoryType = {
  name: "DesktopScreen Windows",
  args: { system: "windows" },
};

export const LinuxStory: StoryType = {
  name: "DesktopScreen Linux",
  args: { system: "linux" },
};

export const MobileStory: StoryType = {
  name: "DesktopScreen Phone",
  args: { system: "mobile" },
};

export const UnknownSystemStory: StoryType = {
  name: "DesktopScreen Unknown system",
  args: { system: "unknown" },
};
