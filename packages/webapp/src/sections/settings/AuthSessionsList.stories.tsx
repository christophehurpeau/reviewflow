import type { AuthSessionSummary } from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { fn } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { AuthSessionsList } from "./AuthSessionsList.tsx";

const currentSession: AuthSessionSummary = {
  _id: "current",
  client: "browser",
  userAgent:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  createdAt: new Date("2026-12-12T09:00:00Z"),
  isCurrent: true,
};

const editorSession: AuthSessionSummary = {
  _id: "editor",
  client: "editor",
  createdAt: new Date("2026-12-08T14:00:00Z"),
  isCurrent: false,
};

const firefoxSession: AuthSessionSummary = {
  _id: "firefox",
  client: "browser",
  userAgent:
    "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0",
  createdAt: new Date("2026-12-03T08:00:00Z"),
  isCurrent: false,
};

const unknownSession: AuthSessionSummary = {
  _id: "unknown",
  client: "browser",
  userAgent: "curl/8.7.1",
  createdAt: new Date("2026-12-02T08:00:00Z"),
  isCurrent: false,
};

const callbacks = {
  onRevoke: fn(() => Promise.resolve()),
  onRevokeOthers: fn(() => Promise.resolve()),
};

// sessions hold dates: kept out of `args`, which storybook walks to infer argTypes
const meta = {
  component: AuthSessionsList,
  parameters: {
    componentSubtitle:
      "Lists the signed in browsers and editors, signs them out",
  },
  args: callbacks,
  render: (args) => (
    <AuthSessionsList {...args} sessions={[currentSession, editorSession]} />
  ),
} satisfies Meta<typeof AuthSessionsList>;

export default meta;

export const PreviewStory: StoryObj<typeof AuthSessionsList> = {
  name: "AuthSessionsList Preview",
};

export const VariantsStory: StoryObj<typeof AuthSessionsList> = {
  name: "AuthSessionsList Variants",
  render: () => (
    <Story>
      <Story.Section title="only the current session">
        <AuthSessionsList {...callbacks} sessions={[currentSession]} />
      </Story.Section>
      <Story.Section title="browsers and an editor">
        <AuthSessionsList
          {...callbacks}
          sessions={[currentSession, editorSession, firefoxSession]}
        />
      </Story.Section>
      <Story.Section title="user agent not recognized">
        <AuthSessionsList
          {...callbacks}
          sessions={[currentSession, unknownSession]}
        />
      </Story.Section>
    </Story>
  ),
};
