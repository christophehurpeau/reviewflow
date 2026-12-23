import type { UncommittedFile, WorktreeRemovalStatus } from "@reviewflow/sdk";
import type { Meta, StoryObj } from "@storybook/react-native";
import type { ReactNode } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { Story } from "../stories/Story.tsx";
import { RemoveWorktreeButton } from "./remove-worktree-button.tsx";

const path = "/Users/me/dev/app/.claude/worktrees/sign-up";

const uncommittedFiles: UncommittedFile[] = [
  { path: "app/.expo/types/router.d.ts", kind: "modified", fingerprint: "1" },
  { path: "notes.md", kind: "untracked", fingerprint: "2" },
];

const cleanStatus: WorktreeRemovalStatus = {
  path,
  main: false,
  branch: "feat/sign-up",
  modified: 0,
  untracked: 0,
  uncommittedFiles: [],
  unpushedCommits: 0,
  lock: null,
  processesInside: [],
  localOnlyIgnored: [],
};

const dirtyStatus: WorktreeRemovalStatus = {
  ...cleanStatus,
  modified: 1,
  untracked: 1,
  uncommittedFiles,
};

const onRemove = fn(() =>
  Promise.resolve({ path, branch: null, branchError: null }),
);

interface ExampleProps {
  text: string;
  status: WorktreeRemovalStatus;
  canDiscardFiles?: boolean;
}

function Example({ text, status, canDiscardFiles }: ExampleProps): ReactNode {
  return (
    <RemoveWorktreeButton
      text={text}
      path={path}
      canDiscardFiles={canDiscardFiles}
      readCheck={() =>
        Promise.resolve({ status, branchSpent: false, notice: null })
      }
      onRemove={onRemove}
      onRemoved={fn()}
    />
  );
}

const meta = {
  component: RemoveWorktreeButton,
  parameters: {
    componentSubtitle:
      "Removes a worktree behind a confirmation naming what would be lost",
  },
} satisfies Meta<typeof RemoveWorktreeButton>;

export default meta;

export const PreviewStory: StoryObj<typeof RemoveWorktreeButton> = {
  name: "RemoveWorktreeButton Preview",
  render: () => <Example text="Remove" status={cleanStatus} />,
};

export const VariantsStory: StoryObj<typeof RemoveWorktreeButton> = {
  name: "RemoveWorktreeButton Variants",
  render: () => (
    <Story>
      <Story.Section title="nothing to lose">
        <Example text="Remove clean" status={cleanStatus} />
      </Story.Section>
      <Story.Section title="uncommitted files, refused">
        <Example text="Remove dirty" status={dirtyStatus} />
      </Story.Section>
      <Story.Section title="uncommitted files, each to approve">
        <Example
          canDiscardFiles
          text="Remove approving files"
          status={dirtyStatus}
        />
      </Story.Section>
      <Story.Section title="too many uncommitted files to approve">
        <Example
          canDiscardFiles
          text="Remove too many files"
          status={{ ...dirtyStatus, modified: 30, uncommittedFiles: null }}
        />
      </Story.Section>
    </Story>
  ),
};

export const DiscardFilesStory: StoryObj<typeof RemoveWorktreeButton> = {
  name: "RemoveWorktreeButton Discard files",
  render: () => (
    <Story>
      <Example canDiscardFiles text="Remove worktree" status={dirtyStatus} />
    </Story>
  ),
  // one file left unchecked is one nobody agreed to lose: the confirm button waits for all of them
  play: async () => {
    await userEvent.click(
      await screen.findByRole("button", { name: `Remove worktree: ${path}` }),
    );
    const confirm = await screen.findByRole("button", { name: "Remove" });
    const boxes = [
      await screen.findByRole("checkbox", { name: /router\.d\.ts/ }),
      await screen.findByRole("checkbox", { name: /notes\.md/ }),
    ] as const;
    await expect(confirm).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(boxes[0]);
    await expect(confirm).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(boxes[1]);
    await waitFor(async () =>
      expect(confirm).not.toHaveAttribute("aria-disabled", "true"),
    );
    await userEvent.click(confirm);
    await waitFor(async () =>
      expect(onRemove).toHaveBeenCalledWith(false, {
        closeProcesses: false,
        discardFiles: uncommittedFiles,
      }),
    );
  },
};
