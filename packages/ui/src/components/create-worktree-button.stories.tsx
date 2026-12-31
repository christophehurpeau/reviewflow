import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "alouette";
import type { ReactElement } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { Story } from "../stories/Story.tsx";
import {
  CreateWorktreeButton,
  WorktreeCreatedNotice,
} from "./create-worktree-button.tsx";

const meta = {
  component: CreateWorktreeButton,
  parameters: {
    componentSubtitle:
      "Checks a branch or a pull request out beside the others",
  },
  args: { onCreate: fn(() => Promise.resolve()) },
} satisfies Meta<typeof CreateWorktreeButton>;

export default meta;

type StoryType = StoryObj<typeof meta>;

const path = "/Users/ada/dev/storefront/.claude/worktrees/feat+cart-cache";

export const PreviewStory: StoryType = {
  name: "Preview",
  play: async ({ args, canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: /Create worktree/ }),
    );
    await expect(args.onCreate).toHaveBeenCalledOnce();
  },
};

export const VariantsStory: StoryType = {
  name: "Variants",
  render: (): ReactElement => (
    <Story>
      <Story.Section title="Refused">
        <View className="items-start">
          <CreateWorktreeButton
            onCreate={() => Promise.reject(new Error(`${path} already exists`))}
          />
        </View>
      </Story.Section>
      <Story.Section title="Created">
        <WorktreeCreatedNotice
          created={{
            path,
            branch: "feat/cart-cache",
            setupError: null,
            hooksSkipped: false,
          }}
          onDismiss={fn()}
        />
      </Story.Section>
      <Story.Section title="Created, its setup failed">
        <WorktreeCreatedNotice
          created={{
            path,
            branch: "feat/cart-cache",
            setupError: "ERR_PNPM_OUTDATED_LOCKFILE",
            hooksSkipped: false,
          }}
          onDismiss={fn()}
        />
      </Story.Section>
      <Story.Section title="Created from a fork">
        <WorktreeCreatedNotice
          created={{
            path: "/Users/ada/dev/storefront/.claude/worktrees/pr-482",
            branch: null,
            setupError: null,
            hooksSkipped: true,
          }}
          onDismiss={fn()}
        />
      </Story.Section>
    </Story>
  ),
};
