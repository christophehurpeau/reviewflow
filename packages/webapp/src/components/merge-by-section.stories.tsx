import type { Meta, StoryObj } from "@storybook/react-native";
import { fn } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { MergeBySection } from "./merge-by-section.tsx";

const onSetMergeBy = fn(() => Promise.resolve());

const notChosen = {
  label: "Not chosen",
  description:
    "Each organization's default applies, set by its owners. Without one, reviewflow merges for you.",
};

const meta = {
  component: MergeBySection,
  parameters: {
    componentSubtitle:
      "Chooses whether reviewflow may merge in place of the viewer or of an org's members",
  },
  args: {
    title: "Merges",
    intro:
      "Who merges a pull request when you ask for it to be merged automatically.",
    audience: "me",
    notChosen,
    mergeBy: undefined,
    disabled: false,
    onSetMergeBy,
  },
} satisfies Meta<typeof MergeBySection>;

export default meta;

export const PreviewStory: StoryObj<typeof meta> = {
  name: "MergeBySection Preview",
};

export const VariantsStory: StoryObj<typeof meta> = {
  name: "MergeBySection Variants",
  render: () => (
    <Story>
      <Story.Section title="me, not chosen">
        <MergeBySection
          title="Merges"
          intro="Who merges a pull request when you ask for it to be merged automatically."
          audience="me"
          notChosen={notChosen}
          mergeBy={undefined}
          onSetMergeBy={onSetMergeBy}
        />
      </Story.Section>
      <Story.Section title="me, reviewflow can merge">
        <MergeBySection
          title="Merges"
          intro="Who merges a pull request when you ask for it to be merged automatically."
          audience="me"
          notChosen={notChosen}
          mergeBy="reviewflow"
          onSetMergeBy={onSetMergeBy}
        />
      </Story.Section>
      <Story.Section title="me, always merged by me">
        <MergeBySection
          title="Merges"
          intro="Who merges a pull request when you ask for it to be merged automatically."
          audience="me"
          notChosen={notChosen}
          mergeBy="self"
          onSetMergeBy={onSetMergeBy}
        />
      </Story.Section>
      <Story.Section title="me, with the choice that applies and its origin">
        <MergeBySection
          title="My merges in reviewflow"
          intro="Who merges a pull request of reviewflow when you ask for it to be merged automatically."
          audience="me"
          applies={{
            value: "always merged by you",
            origin: "the default of reviewflow",
          }}
          notChosen={{
            label: "Not chosen for reviewflow",
            description:
              "Your preferences in Settings choose nothing, so the default of reviewflow applies: always merged by you.",
          }}
          mergeBy={undefined}
          onSetMergeBy={onSetMergeBy}
        />
      </Story.Section>
      <Story.Section title="members, disabled">
        <MergeBySection
          disabled
          title="Default merges in reviewflow"
          intro="Who merges for the members who chose nothing."
          audience="members"
          notChosen={{
            label: "No default",
            description:
              "reviewflow merges in its own name for members who chose nothing.",
          }}
          mergeBy="self"
          onSetMergeBy={onSetMergeBy}
        />
      </Story.Section>
    </Story>
  ),
};
