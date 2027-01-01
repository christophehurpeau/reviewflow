import type {
  QueryAccountRepositoriesParams,
  RepositorySummary,
} from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { expect, fn, within } from "storybook/test";
import { loaded } from "#/sections/stats/statsFixtures.ts";
import { RepositoriesScreen } from "./RepositoriesScreen.tsx";

const buildRepository = (
  _id: number,
  name: string,
  archived = false,
): RepositorySummary => ({
  _id,
  name,
  fullName: `octo-org/${name}`,
  emoji: "",
  accountLogin: "octo-org",
  archived,
});

const installationUrl =
  "https://github.com/organizations/octo-org/settings/installations/12";

const meta = {
  component: RepositoriesScreen,
  parameters: { componentSubtitle: "Repositories of an account" },
  args: { isOrg: true, repositoryAccessUrl: installationUrl },
  render: (args) => (
    <RepositoriesScreen
      {...args}
      repositories={loaded<RepositorySummary[], QueryAccountRepositoriesParams>(
        [
          buildRepository(1, "api"),
          buildRepository(2, "website"),
          buildRepository(3, "legacy", true),
        ],
      )}
      onSelectRepository={fn()}
    />
  ),
} satisfies Meta<typeof RepositoriesScreen>;

export default meta;

export const OrganizationStory: StoryObj<typeof RepositoriesScreen> = {
  name: "RepositoriesScreen Organization",
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("link", {
        name: "Manage repositories on GitHub",
      }),
    ).toHaveAttribute("href", installationUrl);
  },
};

export const EmptyPersonalStory: StoryObj<typeof RepositoriesScreen> = {
  name: "RepositoriesScreen Empty personal account",
  args: {
    isOrg: false,
    repositoryAccessUrl: "https://github.com/settings/installations/12",
  },
  render: (args) => (
    <RepositoriesScreen
      {...args}
      repositories={loaded<RepositorySummary[], QueryAccountRepositoriesParams>(
        [],
      )}
      onSelectRepository={fn()}
    />
  ),
};
