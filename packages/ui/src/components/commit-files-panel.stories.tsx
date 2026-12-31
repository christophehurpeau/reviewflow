import type { CheckoutBranchDiffResponse } from "@reviewflow/sdk";
import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "alouette";
import type { ReactElement, ReactNode } from "react";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { Story } from "../stories/Story.tsx";
import type {
  CommitDraft,
  CommitFilesPanelProps,
} from "./commit-files-panel.tsx";
import { CommitFilesPanel, emptyCommitDraft } from "./commit-files-panel.tsx";

const diff: CheckoutBranchDiffResponse = {
  scope: "uncommitted",
  whitespace: "show",
  branch: "feat/cart-cache",
  headSha: "a".repeat(40),
  base: null,
  mergeBase: null,
  patch: "",
  omitted: [],
  untrackedCount: 1,
  groups: [],
  files: [
    {
      path: "src/cart/totals.ts",
      previousPath: null,
      status: "modified",
      additions: 12,
      deletions: 3,
    },
    {
      path: "src/cart/cache.ts",
      previousPath: null,
      status: "added",
      additions: 40,
      deletions: 0,
    },
    {
      path: "src/cart/sum.ts",
      previousPath: "src/sum.ts",
      status: "renamed",
      additions: 0,
      deletions: 0,
    },
    {
      path: "assets/cart.png",
      previousPath: null,
      status: "deleted",
      additions: null,
      deletions: null,
    },
  ],
  fingerprints: {
    "src/cart/totals.ts": "1",
    "src/cart/cache.ts": "2",
    "src/cart/sum.ts": "3",
    "src/sum.ts": "missing",
    "assets/cart.png": "missing",
  },
};

function StatefulPanel({
  draft: initial,
  ...props
}: CommitFilesPanelProps): ReactNode {
  const [draft, setDraft] = useState<CommitDraft>(initial);
  return <CommitFilesPanel {...props} draft={draft} onDraftChange={setDraft} />;
}

const meta = {
  component: CommitFilesPanel,
  parameters: {
    componentSubtitle: "Commits some of the uncommitted files",
  },
  args: {
    diff,
    draft: emptyCommitDraft,
    onDraftChange: fn(),
    onCommit: fn(() => Promise.resolve({ sha: "c0ffee1234567890" })),
  },
  render: (args) => <StatefulPanel {...args} />,
} satisfies Meta<typeof CommitFilesPanel>;

export default meta;

export const PreviewStory: StoryObj<typeof CommitFilesPanel> = {
  name: "CommitFilesPanel Preview",
  decorators: [
    (RenderedStory): ReactElement => (
      <View className="p-l">
        <RenderedStory />
      </View>
    ),
  ],
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Commit files" }),
    );
    await userEvent.click(
      canvas.getByRole("checkbox", { name: "src/cart/sum.ts" }),
    );
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Commit message" }),
      "refactor: move sum",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Commit 1 file" }),
    );
    await expect(args.onCommit).toHaveBeenCalledWith({
      message: "refactor: move sum",
      headSha: diff.headSha,
      branch: "feat/cart-cache",
      files: [
        { path: "src/sum.ts", fingerprint: "missing" },
        { path: "src/cart/sum.ts", fingerprint: "3" },
      ],
    });
    await expect(await canvas.findByText("Committed c0ffee1.")).toBeVisible();
  },
};

export const VariantsStory: StoryObj<typeof CommitFilesPanel> = {
  name: "CommitFilesPanel Variants",
  render: (args) => (
    <Story>
      <Story.Section title="picked, one changed since, one being written">
        <StatefulPanel
          {...args}
          diff={{
            ...diff,
            fingerprints: {
              "src/cart/totals.ts": "1",
              "src/cart/cache.ts": "written again",
              "src/cart/sum.ts": "3",
              "src/sum.ts": "missing",
            },
          }}
          draft={{
            ...emptyCommitDraft,
            open: true,
            message: "feat: cache the totals",
            picked: new Map([
              ["src/cart/totals.ts", "1"],
              ["src/cart/cache.ts", "2"],
            ]),
          }}
        />
      </Story.Section>
      <Story.Section title="on a detached HEAD, nothing picked">
        <StatefulPanel
          {...args}
          diff={{ ...diff, branch: null }}
          draft={{ ...emptyCommitDraft, open: true }}
        />
      </Story.Section>
      <Story.Section title="closed">
        <StatefulPanel {...args} />
      </Story.Section>
      <Story.Section title="just committed, nothing left">
        <StatefulPanel
          {...args}
          diff={{ ...diff, files: [], fingerprints: {} }}
          draft={{ ...emptyCommitDraft, committedSha: "c0ffee1234567890" }}
        />
      </Story.Section>
    </Story>
  ),
};
