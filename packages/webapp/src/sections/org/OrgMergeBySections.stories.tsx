import type { Meta, StoryObj } from "@storybook/react-native";
import { fn } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { OrgMergeBySections } from "./OrgMergeBySections.tsx";

const onSetMyMergeBy = fn(() => Promise.resolve());
const onSetOrgMergeBy = fn(() => Promise.resolve());

const meta = {
  component: OrgMergeBySections,
  parameters: {
    componentSubtitle:
      "The member's own merge choice in an org, beside the default its owners set",
  },
  args: {
    orgLogin: "reviewflow",
    myMergeBy: undefined,
    policy: { _id: 1, mergeBy: undefined, viewerIsOwner: true },
    onSetMyMergeBy,
    onSetOrgMergeBy,
  },
} satisfies Meta<typeof OrgMergeBySections>;

export default meta;

export const PreviewStory: StoryObj<typeof meta> = {
  name: "OrgMergeBySections Preview",
};

export const VariantsStory: StoryObj<typeof meta> = {
  name: "OrgMergeBySections Variants",
  render: () => (
    <Story>
      <Story.Section title="owner, nothing chosen">
        <OrgMergeBySections
          orgLogin="reviewflow"
          myMergeBy={undefined}
          policy={{ _id: 1, mergeBy: undefined, viewerIsOwner: true }}
          onSetMyMergeBy={onSetMyMergeBy}
          onSetOrgMergeBy={onSetOrgMergeBy}
        />
      </Story.Section>
      <Story.Section title="member, own choice over the org default">
        <OrgMergeBySections
          orgLogin="reviewflow"
          myMergeBy="reviewflow"
          policy={{ _id: 1, mergeBy: "self", viewerIsOwner: false }}
          onSetMyMergeBy={onSetMyMergeBy}
          onSetOrgMergeBy={onSetOrgMergeBy}
        />
      </Story.Section>
    </Story>
  ),
};
