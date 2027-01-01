import type { Meta, StoryObj } from "@storybook/react-native";
import { fn } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { ToolsNoticeCard } from "./ToolsNotice.tsx";
import type { ToolsStatusResponse } from "./toolsStatus.ts";

const loggedOut: ToolsStatusResponse = {
  gh: "loggedOut",
  git: "ready",
  detail: null,
};

const meta = {
  component: ToolsNoticeCard,
  parameters: {
    componentSubtitle: "What is wrong with gh and git, and what fixes it",
  },
  args: { status: loggedOut, system: "mac", onCheck: fn(async () => {}) },
} satisfies Meta<typeof ToolsNoticeCard>;

export default meta;

export const PreviewStory: StoryObj<typeof ToolsNoticeCard> = {
  name: "ToolsNoticeCard Preview",
};

export const VariantsStory: StoryObj<typeof ToolsNoticeCard> = {
  name: "ToolsNoticeCard Variants",
  render: ({ onCheck }) => (
    <Story>
      <Story.Section title="gh logged out">
        <ToolsNoticeCard status={loggedOut} system="mac" onCheck={onCheck} />
      </Story.Section>
      <Story.Section title="gh logged out, with a detail">
        <ToolsNoticeCard
          status={{
            ...loggedOut,
            detail: "no oauth token found for github.com",
          }}
          system="mac"
          onCheck={onCheck}
        />
      </Story.Section>
      <Story.Section title="gh missing, on Windows">
        <ToolsNoticeCard
          status={{ gh: "missing", git: "ready", detail: null }}
          system="windows"
          onCheck={onCheck}
        />
      </Story.Section>
      <Story.Section title="git missing, on Linux">
        <ToolsNoticeCard
          status={{ gh: "ready", git: "missing", detail: null }}
          system="linux"
          onCheck={onCheck}
        />
      </Story.Section>
      <Story.Section title="both missing">
        <ToolsNoticeCard
          status={{ gh: "missing", git: "missing", detail: null }}
          system="mac"
          onCheck={onCheck}
        />
      </Story.Section>
    </Story>
  ),
};
