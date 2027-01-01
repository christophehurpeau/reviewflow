import type { OrgSummary } from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { expect, fn, within } from "storybook/test";
import { installUrl } from "#/githubInstallation.ts";
import { loaded } from "#/sections/stats/statsFixtures.ts";
import { SettingsHomeScreen } from "./SettingsHomeScreen.tsx";

const buildOrg = (_id: number, login: string): OrgSummary => ({
  _id,
  login,
  status: "active",
  installationId: _id,
  allowPersonalTokens: false,
  paidEnabled: false,
});

const callbacks = {
  onSelectPreferences: fn(),
  onSelectSessions: fn(),
  onSelectApiTokens: fn(),
  onSelectUser: fn(),
  onSelectOrg: fn(),
  onSelectAdmin: fn(),
};

const meta = {
  component: SettingsHomeScreen,
  parameters: { componentSubtitle: "Entry to the settings of every account" },
  args: { userLogin: "ada", isAdmin: false },
  render: (args) => (
    <SettingsHomeScreen
      {...args}
      {...callbacks}
      orgs={loaded<OrgSummary[], Record<string, never>>([
        buildOrg(1, "octo-org"),
        buildOrg(2, "globex"),
      ])}
    />
  ),
} satisfies Meta<typeof SettingsHomeScreen>;

export default meta;

export const OrganizationsStory: StoryObj<typeof SettingsHomeScreen> = {
  name: "SettingsHomeScreen Organizations",
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("link", {
        name: "Install on another account",
      }),
    ).toHaveAttribute("href", installUrl);
  },
};

export const NoOrganizationStory: StoryObj<typeof SettingsHomeScreen> = {
  name: "SettingsHomeScreen No organization",
  render: (args) => (
    <SettingsHomeScreen
      {...args}
      {...callbacks}
      orgs={loaded<OrgSummary[], Record<string, never>>([])}
    />
  ),
};
