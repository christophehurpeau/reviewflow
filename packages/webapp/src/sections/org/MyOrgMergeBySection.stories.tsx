import type { Meta, StoryObj } from "@storybook/react-native";
import { fn } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { MyOrgMergeBySection } from "./MyOrgMergeBySection.tsx";

const onSetMyMergeBy = fn(() => Promise.resolve());

const meta = {
  component: MyOrgMergeBySection,
  parameters: {
    componentSubtitle:
      "The member's merge choice in an org, with the choice that applies and where it was made",
  },
  args: {
    orgLogin: "reviewflow",
    myMergeBy: undefined,
    userMergeBy: undefined,
    orgDefaultMergeBy: undefined,
    onSetMyMergeBy,
  },
} satisfies Meta<typeof MyOrgMergeBySection>;

export default meta;

export const PreviewStory: StoryObj<typeof meta> = {
  name: "MyOrgMergeBySection Preview",
};

export const VariantsStory: StoryObj<typeof meta> = {
  name: "MyOrgMergeBySection Variants",
  render: () => (
    <Story>
      <Story.Section title="nothing chosen anywhere">
        <MyOrgMergeBySection
          orgLogin="reviewflow"
          myMergeBy={undefined}
          userMergeBy={undefined}
          orgDefaultMergeBy={undefined}
          onSetMyMergeBy={onSetMyMergeBy}
        />
      </Story.Section>
      <Story.Section title="not chosen here: the org default applies">
        <MyOrgMergeBySection
          orgLogin="reviewflow"
          myMergeBy={undefined}
          userMergeBy={undefined}
          orgDefaultMergeBy="self"
          onSetMyMergeBy={onSetMyMergeBy}
        />
      </Story.Section>
      <Story.Section title="not chosen here: the user's preferences apply over the org default">
        <MyOrgMergeBySection
          orgLogin="reviewflow"
          myMergeBy={undefined}
          userMergeBy="reviewflow"
          orgDefaultMergeBy="self"
          onSetMyMergeBy={onSetMyMergeBy}
        />
      </Story.Section>
      <Story.Section title="chosen here, over the user's preferences and the org default">
        <MyOrgMergeBySection
          orgLogin="reviewflow"
          myMergeBy="self"
          userMergeBy="reviewflow"
          orgDefaultMergeBy="reviewflow"
          onSetMyMergeBy={onSetMyMergeBy}
        />
      </Story.Section>
    </Story>
  ),
};
