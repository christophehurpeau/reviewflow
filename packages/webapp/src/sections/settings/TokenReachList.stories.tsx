import type { OrgSummary } from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { Story } from "#storybook/Story.tsx";
import { TokenReachList } from "./TokenReachList.tsx";

const buildOrg = (
  _id: number,
  login: string,
  allowPersonalTokens: boolean,
  paidEnabled = true,
): OrgSummary => ({
  _id,
  login,
  status: "active",
  allowPersonalTokens,
  paidEnabled,
});

const meta = {
  component: TokenReachList,
  parameters: {
    componentSubtitle: "The accounts a personal token can read",
  },
  args: {
    userLogin: "christophehurpeau",
    userPaidEnabled: true,
    orgs: [buildOrg(1, "octo-org", true), buildOrg(2, "reviewflow", false)],
  },
} satisfies Meta<typeof TokenReachList>;

export default meta;

export const PreviewStory: StoryObj<typeof meta> = {
  name: "TokenReachList Preview",
};

export const VariantsStory: StoryObj<typeof meta> = {
  name: "TokenReachList Variants",
  render: () => (
    <Story>
      <Story.Section title="no org">
        <TokenReachList
          userPaidEnabled
          userLogin="christophehurpeau"
          orgs={[]}
        />
      </Story.Section>
      <Story.Section title="every org allows">
        <TokenReachList
          userPaidEnabled
          userLogin="christophehurpeau"
          orgs={[buildOrg(1, "octo-org", true)]}
        />
      </Story.Section>
      <Story.Section title="one org does not allow">
        <TokenReachList
          userPaidEnabled
          userLogin="christophehurpeau"
          orgs={[
            buildOrg(1, "octo-org", true),
            buildOrg(2, "reviewflow", false),
          ]}
        />
      </Story.Section>
      <Story.Section title="several orgs do not allow">
        <TokenReachList
          userPaidEnabled
          userLogin="christophehurpeau"
          orgs={[
            buildOrg(2, "reviewflow", false),
            buildOrg(3, "globex", false),
            buildOrg(4, "initech", false),
          ]}
        />
      </Story.Section>
      <Story.Section title="own account not enabled">
        <TokenReachList
          userLogin="christophehurpeau"
          userPaidEnabled={false}
          orgs={[buildOrg(1, "octo-org", true)]}
        />
      </Story.Section>
      <Story.Section title="orgs not enabled">
        <TokenReachList
          userPaidEnabled
          userLogin="christophehurpeau"
          orgs={[
            buildOrg(1, "octo-org", true),
            buildOrg(2, "reviewflow", true, false),
            buildOrg(3, "globex", false, false),
          ]}
        />
      </Story.Section>
    </Story>
  ),
};
