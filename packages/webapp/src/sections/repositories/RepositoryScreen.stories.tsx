import type { Meta, StoryObj } from "@storybook/react-native";
import type { ComponentProps } from "react";
import { expect, fn, within } from "storybook/test";
import { RepositoryScreen } from "./RepositoryScreen.tsx";

type RepositoryResource = ComponentProps<typeof RepositoryScreen>["repository"];

/** the resource the screen is given, less the two fields only a websocket builds */
const fakeResource = (resource: Record<string, unknown>): RepositoryResource =>
  resource as unknown as RepositoryResource;

const meta = {
  component: RepositoryScreen,
  parameters: {
    componentSubtitle: "One repository of an account: resync and labels",
  },
  args: {
    repositoryName: "reviewflow",
    repository: fakeResource({
      initialLoading: true,
      initialError: false,
      fetched: false,
      fetching: true,
    }),
    onBack: fn(),
    onSync: fn(),
    loadLabels: fn(),
  },
} satisfies Meta<typeof RepositoryScreen>;

export default meta;

export const LoadingStory: StoryObj<typeof RepositoryScreen> = {
  name: "RepositoryScreen Loading",
};

/** also what a repository deleted while the screen is open becomes */
export const UnknownStory: StoryObj<typeof RepositoryScreen> = {
  name: "RepositoryScreen Unknown repository",
  args: {
    repository: fakeResource({
      initialLoading: false,
      initialError: false,
      fetched: true,
      fetching: false,
      data: null,
      meta: { total: 0 },
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("This repository is not known to reviewflow."),
    ).toBeVisible();
  },
};
