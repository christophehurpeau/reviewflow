import type { Meta, StoryObj } from "@storybook/react-native";
import { expect, fn, userEvent, within } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { OpenPullRequestsInSection } from "./open-pull-requests-in-section.tsx";

const onSetOpenPullRequestsIn = fn(() => Promise.resolve());

const meta = {
  component: OpenPullRequestsInSection,
  parameters: {
    componentSubtitle: "Chooses where the viewer's pull requests open",
  },
  args: { openPullRequestsIn: undefined, onSetOpenPullRequestsIn },
} satisfies Meta<typeof OpenPullRequestsInSection>;

export default meta;

export const PreviewStory: StoryObj<typeof meta> = {
  name: "OpenPullRequestsInSection Preview",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText("In the reviewflow app"));
    await expect(onSetOpenPullRequestsIn).toHaveBeenCalledWith("app");
  },
};

export const VariantsStory: StoryObj<typeof meta> = {
  name: "OpenPullRequestsInSection Variants",
  render: () => (
    <Story>
      <Story.Section title="not chosen">
        <OpenPullRequestsInSection
          openPullRequestsIn={undefined}
          onSetOpenPullRequestsIn={onSetOpenPullRequestsIn}
        />
      </Story.Section>
      <Story.Section title="webapp">
        <OpenPullRequestsInSection
          openPullRequestsIn="webapp"
          onSetOpenPullRequestsIn={onSetOpenPullRequestsIn}
        />
      </Story.Section>
      <Story.Section title="github">
        <OpenPullRequestsInSection
          openPullRequestsIn="github"
          onSetOpenPullRequestsIn={onSetOpenPullRequestsIn}
        />
      </Story.Section>
      <Story.Section title="app">
        <OpenPullRequestsInSection
          openPullRequestsIn="app"
          onSetOpenPullRequestsIn={onSetOpenPullRequestsIn}
        />
      </Story.Section>
    </Story>
  ),
};
