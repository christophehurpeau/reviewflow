import type {
  DiffWalkthrough,
  PullRequestEdit,
  ReviewflowPrResponse,
} from "@reviewflow/sdk";
import type { Meta, StoryObj } from "@storybook/react-native";
import {
  Box,
  Button,
  ScreenScrollView,
  Text,
  TextArea,
  ToggleButton,
  View,
} from "alouette";
import { useState } from "react";
import type { ReactElement, ReactNode } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { DraftStore } from "../services/PullRequestDraftsProvider.tsx";
import type { AskAgentProps } from "../slots.tsx";
import * as fixtures from "../stories/fixtures.ts";
import { MockDataSourceProvider } from "../stories/mockDataSource.tsx";
import type { MockDataSourceOptions } from "../stories/mockDataSource.tsx";
import type { PullRequestTab } from "./pull-request-panel.tsx";
import { useQuestionDraft } from "./pull-request-questions.tsx";
import type { PullRequestScreenProps } from "./pull-request-screen.tsx";
import { PullRequestScreen } from "./pull-request-screen.tsx";

interface ScreenCaseProps extends MockDataSourceOptions {
  initialTab: PullRequestTab;
  slots?: Pick<
    PullRequestScreenProps,
    "renderBelowHeader" | "renderHeaderActions"
  >;
  /** the app's button to where checkouts are configured */
  withSettingsAction?: boolean;
  draftStore?: DraftStore;
  openSinceLastReview?: boolean;
}

/** The tab is controlled by the app; here, by state, so the tabs can be pressed. */
function ScreenCase({
  initialTab,
  slots,
  withSettingsAction = false,
  draftStore,
  openSinceLastReview,
  ...options
}: ScreenCaseProps): ReactNode {
  const [tab, setTab] = useState<PullRequestTab>(initialTab);
  return (
    <MockDataSourceProvider {...options}>
      <ScreenScrollView className="bg-screen">
        <PullRequestScreen
          ownerRepo={fixtures.ownerRepo}
          number={fixtures.number}
          tab={tab}
          slots={
            withSettingsAction
              ? {
                  renderRepositoryAction: () => (
                    <Button
                      text="Add it in Settings"
                      accent="neutral"
                      variant="tonal"
                      size="sm"
                    />
                  ),
                }
              : undefined
          }
          draftStore={draftStore}
          openSinceLastReview={openSinceLastReview}
          onTabChange={setTab}
          {...slots}
        />
      </ScreenScrollView>
    </MockDataSourceProvider>
  );
}

const meta = {
  component: PullRequestScreen,
  parameters: {
    componentSubtitle:
      "A pull request as GitHub's page: header, conversation, commits, checks and review",
  },
} satisfies Meta<typeof PullRequestScreen>;

export default meta;

type Story = StoryObj<typeof PullRequestScreen>;

const sectionTabNames = async (
  canvasElement: HTMLElement,
): Promise<string[]> => {
  const sections = await within(canvasElement).findByRole("tablist", {
    name: "Pull request sections",
  });
  return within(sections)
    .getAllByRole("tab")
    .map((tab) => tab.textContent ?? "");
};

export const ConversationStory: Story = {
  name: "PullRequestScreen Conversation",
  render: () => <ScreenCase initialTab="timeline" />,
  play: async ({ canvasElement }) => {
    await expect(await sectionTabNames(canvasElement)).toEqual([
      "Review (2 files)",
      "Conversation",
      "Commits (2)",
      "Checks (4)",
    ]);
  },
};

export const ConversationAsAuthorStory: Story = {
  name: "PullRequestScreen Conversation, read by its author",
  render: () => (
    <ScreenCase
      initialTab="timeline"
      detail={{
        ...fixtures.detail,
        viewer: fixtures.detail.pullRequest.author?.login ?? "",
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    await expect(await sectionTabNames(canvasElement)).toEqual([
      "Conversation",
      "Commits (2)",
      "Checks (4)",
      "Review (2 files)",
    ]);
  },
};

export const ChecksStory: Story = {
  name: "PullRequestScreen Checks",
  render: () => <ScreenCase initialTab="checks" />,
};

export const CommitsStory: Story = {
  name: "PullRequestScreen Commits",
  render: () => <ScreenCase initialTab="commits" />,
};

export const ReviewStory: Story = {
  name: "PullRequestScreen Review, checks blocking",
  render: () => (
    <ScreenCase
      initialTab="review"
      reviewflowPr={{ pr: fixtures.reviewflowPr }}
    />
  ),
};

const onAsk = fn();

export const ReviewQuestionsStory: Story = {
  name: "PullRequestScreen Review, questions to the agent",
  render: () => (
    <ScreenCase
      initialTab="review"
      questions={fixtures.questions}
      onAsk={onAsk}
    />
  ),
  play: async ({ canvasElement }) => {
    onAsk.mockClear();
    const canvas = within(canvasElement);
    await expect(
      // on a line of the diff, whose viewer is loaded lazily
      await canvas.findByText(
        "Is a removed cart ever dropped from the cache?",
        {},
        { timeout: 10_000 },
      ),
    ).toBeVisible();
    await userEvent.click(
      await canvas.findByRole("button", { name: "Ask the agent (2)" }),
    );
    const dialog = within(
      await within(document.body).findByRole("dialog", {
        name: "Ask the agent",
      }),
    );
    // the dialog fades in
    await waitFor(() =>
      expect(dialog.getByText("Which part should I read first?")).toBeVisible(),
    );
    await expect(
      dialog.getByText("Waiting for the agent's answer"),
    ).toBeVisible();
    await userEvent.type(
      dialog.getByRole("textbox", { name: "Question" }),
      "What is left out?",
    );
    await userEvent.click(dialog.getByRole("button", { name: "Ask" }));
    await waitFor(() =>
      expect(onAsk).toHaveBeenCalledWith({
        head: fixtures.headSha,
        base: fixtures.baseSha,
        anchor: null,
        text: "What is left out?",
      }),
    );
  },
};

function QuestionsColumn({ questions, ...asking }: AskAgentProps): ReactNode {
  const draft = useQuestionDraft(asking);
  return (
    <Box
      role="region"
      aria-label="Questions"
      className="surface h-full w-[420px] gap-sm overflow-y-auto"
    >
      {questions.map(({ id, text }) => (
        <Text key={id}>{text}</Text>
      ))}
      <TextArea
        aria-label="Question"
        value={draft.text}
        onChangeText={draft.setText}
      />
    </Box>
  );
}

function AskAsideCase(): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <MockDataSourceProvider questions={fixtures.questions}>
      <ScreenScrollView className="bg-screen">
        <PullRequestScreen
          ownerRepo={fixtures.ownerRepo}
          number={fixtures.number}
          tab="review"
          slots={{
            renderAskAgentButton: ({ questions }) => (
              <ToggleButton
                size="sm"
                text={`Questions (${String(questions.length)})`}
                pressed={open}
                onPressedChange={setOpen}
              />
            ),
            renderReviewAside: ({ asking }) =>
              open && asking !== null ? <QuestionsColumn {...asking} /> : null,
          }}
          onTabChange={() => {}}
        />
      </ScreenScrollView>
    </MockDataSourceProvider>
  );
}

export const ReviewAskAsideStory: Story = {
  name: "PullRequestScreen Review, the app's own column beside the diff",
  parameters: {
    viewport: {
      options: {
        wide: { name: "Wide", styles: { width: "1600px", height: "1000px" } },
      },
    },
  },
  globals: { viewport: { value: "wide" } },
  render: () => <AskAsideCase />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const lineQuestion = await canvas.findByText(
      // on a line of the diff, whose viewer is loaded lazily
      "Is a removed cart ever dropped from the cache?",
      {},
      { timeout: 10_000 },
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Questions (2)" }),
    );
    const column = await canvas.findByRole("region", { name: "Questions" });
    await expect(
      within(column).getByText("Which part should I read first?"),
    ).toBeVisible();
    await expect(
      within(column).getByRole("textbox", { name: "Question" }),
    ).toBeVisible();
    // the story's scroller is as tall as its content: the column must not follow it
    await expect(column.getBoundingClientRect().height).toBeLessThanOrEqual(
      window.innerHeight,
    );
    // the same node: opening the column did not remount the diff
    await expect(lineQuestion).toBeInTheDocument();
    await expect(column.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      lineQuestion.getBoundingClientRect().right,
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Questions (2)" }),
    );
    await waitFor(() =>
      expect(canvas.queryByRole("region", { name: "Questions" })).toBeNull(),
    );
    await expect(lineQuestion).toBeInTheDocument();
    // nothing bounds the height of the scroll view here: sized from it, the
    // files column made it taller, and so on at every frame
    await expect(
      canvas.getByRole("tablist", { name: "Files listed" }).parentElement
        ?.offsetHeight,
    ).toBeLessThanOrEqual(window.innerHeight);
  },
};

const askedLine = {
  path: "src/cart/totals.ts",
  side: "LEFT",
  line: 3,
  startLine: null,
  startSide: null,
};

/** A comment being written on a removed line, on an earlier visit. */
const createDraftOnLine = (): DraftStore => ({
  retentionDays: 7,
  read: (key) =>
    key.endsWith(":review")
      ? {
          comments: [],
          composer: {
            fileKey: askedLine.path,
            anchor: askedLine,
            range: { start: 3, end: 3, side: "deletions" },
          },
          pinned: { head: fixtures.headSha, base: fixtures.baseSha },
        }
      : undefined,
  write: () => {},
  remove: () => {},
});

const onAskLine = fn();
const onEditWhileAsking = fn();

export const ReviewAskOnLineStory: Story = {
  name: "PullRequestScreen Review, a question on a line",
  render: () => (
    <ScreenCase
      initialTab="review"
      questions={[]}
      draftStore={createDraftOnLine()}
      onAsk={onAskLine}
      onEdit={onEditWhileAsking}
    />
  ),
  play: async ({ canvasElement }) => {
    onAskLine.mockClear();
    onEditWhileAsking.mockClear();
    const canvas = within(canvasElement);
    await userEvent.type(
      // on a line of the diff, whose viewer is loaded lazily
      await canvas.findByRole(
        "textbox",
        { name: "Comment" },
        { timeout: 10_000 },
      ),
      "Why drop it?",
    );
    // the toolbar's comes first, then the composer's
    const [, askOnLine] = canvas.getAllByRole("button", {
      name: "Ask the agent",
    });
    if (askOnLine === undefined) throw new Error("no question on the line");
    await userEvent.click(askOnLine);
    await waitFor(() =>
      expect(onAskLine).toHaveBeenCalledWith({
        head: fixtures.headSha,
        base: fixtures.baseSha,
        anchor: {
          ...askedLine,
          excerpt: "export const totalsOf = (cart: Cart) => {",
        },
        text: "Why drop it?",
      }),
    );
    await expect(onEditWhileAsking).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(canvas.queryByRole("textbox", { name: "Comment" })).toBeNull(),
    );
  },
};

export const ReviewChecksPassedStory: Story = {
  name: "PullRequestScreen Review, checks passed",
  render: () => (
    <ScreenCase
      initialTab="review"
      reviewflowPr={{
        pr: {
          ...fixtures.reviewflowPr,
          checks: {
            ...fixtures.reviewflowPr.checks,
            conclusion: "passed",
            failed: 0,
            running: 0,
            failedNames: [],
          },
        },
      }}
    />
  ),
};

export const ReviewMergeBlockedStory: Story = {
  name: "PullRequestScreen Review, merge blocked",
  render: () => (
    <ScreenCase
      initialTab="review"
      detail={{
        ...fixtures.detail,
        pullRequest: { ...fixtures.detail.pullRequest, mergeState: "blocked" },
      }}
      reviewflowPr={{
        pr: { ...fixtures.reviewflowPr, conversationResolutionRequired: true },
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("This pull request cannot be merged yet"),
    ).toBeVisible();
    await expect(
      canvas.getByText("An approving review is required."),
    ).toBeVisible();
    await expect(
      canvas.getByText(
        "1 unresolved conversation (the base branch requires them resolved).",
      ),
    ).toBeVisible();
    await expect(
      canvas.queryByText("1 check failing: e2e / checkout."),
    ).toBeNull();
  },
};

export const AutoMergeAskedOfReviewflowStory: Story = {
  name: "PullRequestScreen Conversation, auto-merge asked of reviewflow",
  render: () => (
    <ScreenCase
      initialTab="timeline"
      detail={{
        ...fixtures.detail,
        pullRequest: {
          ...fixtures.detail.pullRequest,
          mergeState: "blocked",
          mergeMethods: ["squash"],
          viewerCanEnableAutoMerge: true,
          labels: [
            ...fixtures.detail.pullRequest.labels,
            { name: "automerge", color: "0e8a16", description: null },
          ],
        },
      }}
      reviewflowPr={{
        pr: {
          ...fixtures.reviewflowPr,
          automergeLabel: "automerge",
          autoMergeCommitMessage: {
            title: "feat: cart totals (#42)",
            body: "",
          },
        },
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText("Auto-merge by reviewflow"),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "When reviewflow merges" }),
    ).toBeVisible();
    await expect(
      canvas.getByRole("button", { name: "Cancel auto-merge" }),
    ).toBeVisible();
  },
};

export const AutoMergeWithSkipCiStory: Story = {
  name: "PullRequestScreen Conversation, auto-merge with [skip ci]",
  render: () => (
    <ScreenCase
      initialTab="timeline"
      detail={{
        ...fixtures.detail,
        pullRequest: {
          ...fixtures.detail.pullRequest,
          mergeState: "blocked",
          mergeMethods: ["squash"],
          viewerCanEnableAutoMerge: true,
        },
      }}
      reviewflowPr={{
        pr: {
          ...fixtures.reviewflowPr,
          automergeLabel: "automerge",
          skipCiLabel: "skip-ci",
          autoMergeCommitMessage: {
            title: `feat: cart totals (#${String(fixtures.detail.pullRequest.number)})`,
            body: "",
          },
        },
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Auto-merge options" }),
    );
    await userEvent.click(
      await page.findByRole("menuitemradio", {
        name: /Enable auto-merge \[skip ci\]/,
      }),
    );
    await expect(
      await canvas.findByRole("button", {
        name: "Enable auto-merge [skip ci]",
      }),
    ).toBeVisible();
  },
};

export const MergeAsAdminStory: Story = {
  name: "PullRequestScreen Conversation, blocked merge confirmed as an admin",
  render: () => (
    <ScreenCase
      initialTab="timeline"
      detail={{
        ...fixtures.detail,
        pullRequest: {
          ...fixtures.detail.pullRequest,
          mergeState: "blocked",
          mergeMethods: ["squash"],
          viewerCanEnableAutoMerge: true,
          viewerCanMergeAsAdmin: true,
        },
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Auto-merge options" }),
    );
    await userEvent.click(
      await page.findByRole("menuitem", { name: /Merge as admin/ }),
    );
    const dialog = within(
      await page.findByRole("alertdialog", {
        name: "Merge this pull request as an admin?",
      }),
    );
    // the dialog fades in
    await waitFor(() =>
      expect(
        dialog.getByText(/bypassing the branch protections\. Blocked: /),
      ).toBeVisible(),
    );
    await expect(
      dialog.getByRole("button", { name: "Squash and merge as admin" }),
    ).toBeVisible();
  },
};

export const AutoMergeSkipCiLabelledStory: Story = {
  name: "PullRequestScreen Conversation, auto-merge on a pull request labelled skip-ci",
  render: () => (
    <ScreenCase
      initialTab="timeline"
      detail={{
        ...fixtures.detail,
        pullRequest: {
          ...fixtures.detail.pullRequest,
          mergeState: "blocked",
          mergeMethods: ["squash"],
          viewerCanEnableAutoMerge: true,
          labels: [{ name: "skip-ci", color: "a5d6ff", description: null }],
        },
      }}
      reviewflowPr={{
        pr: {
          ...fixtures.reviewflowPr,
          automergeLabel: "automerge",
          skipCiLabel: "skip-ci",
        },
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("button", {
        name: "Enable auto-merge [skip ci]",
      }),
    ).toBeVisible();
  },
};

const lastReview = {
  oid: fixtures.baseSha,
  submittedAt: "2026-11-05T09:05:00.000Z",
};

const emptyWalkthrough: DiffWalkthrough = {
  version: 2,
  head: fixtures.headSha,
  base: fixtures.baseSha,
  writtenAt: "2026-11-05T12:00:00.000Z",
  title: "Cache the cart's totals",
  ticket: null,
  problem: {
    text: "The totals are computed at each render.",
    sources: [],
  },
  weaknesses: [],
  chapters: [],
  hunks: {},
};

export const ReviewSinceLastReviewStory: Story = {
  name: "PullRequestScreen Review, opened since the last review",
  render: () => (
    <ScreenCase
      openSinceLastReview
      initialTab="review"
      viewerLastReview={lastReview}
      walkthrough={emptyWalkthrough}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const since = await canvas.findByRole(
      "tab",
      { name: "Since your last review" },
      { timeout: 10_000 },
    );
    await expect(since).toHaveAttribute("aria-selected", "true");
    await expect(
      canvas.queryByText("All changes are shown", { exact: false }),
    ).toBeNull();
    // said at the top, and gone once the reader chooses
    const line = "Showing changes since your review on";
    await expect(await canvas.findByText(line, { exact: false })).toBeVisible();
    await expect(canvas.getByRole("tab", { name: "Files" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await userEvent.click(
      canvas.getByRole("button", { name: "Show all changes" }),
    );
    await expect(canvas.queryByText(line, { exact: false })).toBeNull();
    await waitFor(() =>
      expect(canvas.getByRole("tab", { name: "All changes" })).toHaveAttribute(
        "aria-selected",
        "true",
      ),
    );
  },
};

export const ReviewSinceLastReviewUnavailableStory: Story = {
  name: "PullRequestScreen Review, opened since a last review, without one",
  render: () => (
    <ScreenCase
      openSinceLastReview
      initialTab="review"
      walkthrough={emptyWalkthrough}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole(
        "tab",
        { name: "Walkthrough" },
        { timeout: 10_000 },
      ),
    ).toHaveAttribute("aria-selected", "true");
    await expect(
      canvas.queryByRole("tab", { name: "Since your last review" }),
    ).toBeNull();
    const notice = "you have no earlier review on this pull request";
    await expect(
      await canvas.findByText(notice, { exact: false }),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Dismiss" }));
    await waitFor(() =>
      expect(canvas.queryByText(notice, { exact: false })).toBeNull(),
    );
  },
};

export const ReviewSinceLastReviewNothingPushedStory: Story = {
  name: "PullRequestScreen Review, opened since the last review, nothing pushed",
  render: () => (
    <ScreenCase
      openSinceLastReview
      initialTab="review"
      viewerLastReview={{ ...lastReview, oid: fixtures.headSha }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByText(
        "nothing was pushed since your last review",
        { exact: false },
        { timeout: 10_000 },
      ),
    ).toBeVisible();
    await expect(
      canvas.queryByRole("tab", { name: "Since your last review" }),
    ).toBeNull();
  },
};

export const ReviewSinceLastReviewUnreadStory: Story = {
  name: "PullRequestScreen Review, opened since a last review GitHub refused",
  render: () => (
    <ScreenCase openSinceLastReview lastReviewUnread initialTab="review" />
  ),
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(
        "GitHub did not give your last review",
        { exact: false },
        { timeout: 10_000 },
      ),
    ).toBeVisible();
  },
};

export const ReviewUnknownToReviewflowStory: Story = {
  name: "PullRequestScreen Review, unknown to reviewflow",
  render: () => <ScreenCase initialTab="review" reviewflowPr={{ pr: null }} />,
};

export const ReviewDiffByCommitStory: Story = {
  name: "PullRequestScreen Review, commit by commit",
  render: () => (
    <ScreenCase initialTab="review" diffsByHead={fixtures.commitDiffs} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText("1 / 2")).toBeVisible();
    await expect(
      canvas.getByText("feat(cart): add a totals cache"),
    ).toBeVisible();
  },
};

export const ReviewEditCodeCommentStory: Story = {
  name: "PullRequestScreen Review, a comment on the code edited and its history",
  render: () => <ScreenCase initialTab="review" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByText("edited"));
    const history = await within(document.body).findByRole("dialog", {
      name: "Edit history",
    });
    await expect(
      await within(history).findByText("First version"),
    ).toBeInTheDocument();
    const [closeButton] = within(history).getAllByRole("button", {
      name: "Close",
    });
    if (closeButton !== undefined) await userEvent.click(closeButton);

    const comment = await canvas.findByText(
      /Should the key include the currency\?/,
    );
    // the description's Edit comes first: the comment's is the last before it
    const editComment = canvas
      .getAllByRole("button", { name: "Edit" })
      .findLast(
        (button) =>
          button.compareDocumentPosition(comment) ===
          Node.DOCUMENT_POSITION_FOLLOWING,
      );
    await expect(editComment).toBeDefined();
    if (editComment !== undefined) await userEvent.click(editComment);
    await expect(
      await canvas.findByRole("textbox", { name: "Edit" }),
    ).toHaveTextContent(/```suggestion/);
  },
};

export const ReviewDiffByCommitNoCheckoutStory: Story = {
  name: "PullRequestScreen Review, commit by commit without a checkout",
  render: () => (
    <ScreenCase
      initialTab="review"
      diffsByHead={fixtures.commitDiffs}
      attachment={{
        status: "notConfigured",
        detail: "no checkout is configured for christophehurpeau/storefront",
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("button", { name: "Read commit by commit" }),
    ).toHaveAttribute("aria-disabled", "true");
    await expect(
      canvas.getByRole("button", {
        name: "Order files for reading (experimental)",
      }),
    ).toHaveAttribute("aria-disabled", "true");
    await expect(canvas.queryByText("1 / 2")).toBeNull();
  },
};

/** Two commits on different files: with a checkout, they would be read one by one. */
export const ReviewDiffGitHubOnlyStory: Story = {
  name: "PullRequestScreen Review, from GitHub only",
  render: () => (
    <ScreenCase
      readsFromGitHubOnly
      initialTab="review"
      diffsByHead={fixtures.commitDiffs}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("button", { name: "Read commit by commit" }),
    ).toHaveAttribute("aria-disabled", "true");
    await expect(
      canvas.getByRole("button", { name: "Hide whitespace changes" }),
    ).toHaveAttribute("aria-disabled", "true");
    await expect(canvas.queryByText("1 / 2")).toBeNull();
    await expect(canvas.queryByText(/local checkout/)).toBeNull();
  },
};

export const ReviewDiffFetchingStory: Story = {
  name: "PullRequestScreen Review, fetching commits",
  render: () => (
    <ScreenCase
      initialTab="review"
      diff={{ value: null, reading: true, step: "fetching" }}
    />
  ),
};

export const ReviewDiffDiffingStory: Story = {
  name: "PullRequestScreen Review, computing diff",
  render: () => (
    <ScreenCase
      initialTab="review"
      diff={{ value: null, reading: true, step: "diffing" }}
    />
  ),
};

export const ReviewDiffRefusedStory: Story = {
  name: "PullRequestScreen Review, no checkout configured",
  render: () => (
    <ScreenCase
      withSettingsAction
      initialTab="review"
      diff={{
        value: null,
        refused: {
          reason: "notConfigured",
          ownerRepo: fixtures.ownerRepo,
          configPath: "/Users/ada/.reviewflow-app/config.json",
          detail: "christophehurpeau/storefront is not in the config file.",
        },
      }}
    />
  ),
};

export const ReviewDiffInvalidPathStory: Story = {
  name: "PullRequestScreen Review, invalid checkout path",
  render: () => (
    <ScreenCase
      initialTab="review"
      diff={{
        value: null,
        refused: {
          reason: "invalidPath",
          ownerRepo: fixtures.ownerRepo,
          configPath: "/Users/ada/.reviewflow-app/config.json",
          detail:
            "/Users/ada/dev/storefront has origin christophehurpeau/web, not christophehurpeau/storefront.",
        },
      }}
    />
  ),
};

export const NotAttachedStory: Story = {
  name: "PullRequestScreen Repository not attached",
  render: () => (
    <ScreenCase
      withSettingsAction
      initialTab="timeline"
      attachment={{
        status: "notConfigured",
        detail: "no checkout is configured for christophehurpeau/storefront",
      }}
    />
  ),
};

export const NotAttachedInvalidPathStory: Story = {
  name: "PullRequestScreen Repository attached to a wrong checkout",
  render: () => (
    <ScreenCase
      withSettingsAction
      initialTab="checks"
      attachment={{
        status: "invalidPath",
        detail:
          "remote.origin.url of /Users/ada/dev/storefront is git@github.com:christophehurpeau/web.git, which does not name christophehurpeau/storefront",
      }}
    />
  ),
};

const keptComment = "A comment left half written before a reload";

/** What the app's store holds after a reload: the new comment being written. */
const createKeptDrafts = (): DraftStore => {
  const drafts = new Map<string, unknown>([
    [`${fixtures.ownerRepo}#${String(fixtures.number)}:comment`, keptComment],
  ]);
  return {
    retentionDays: 7,
    read: (key) => drafts.get(key),
    write: (key, value) => {
      drafts.set(key, value);
    },
    remove: (key) => {
      drafts.delete(key);
    },
  };
};

export const DraftsKeptStory: Story = {
  name: "PullRequestScreen Conversation, draft kept from an earlier visit",
  render: () => (
    <ScreenCase initialTab="timeline" draftStore={createKeptDrafts()} />
  ),
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(keptComment),
    ).toBeInTheDocument();
  },
};

export const LoadingStory: Story = {
  name: "PullRequestScreen Loading",
  render: () => <ScreenCase loading initialTab="timeline" />,
};

export const AppSlotsStory: Story = {
  name: "PullRequestScreen App slots",
  render: () => (
    <ScreenCase
      initialTab="timeline"
      slots={{
        renderHeaderActions: (_ref, detail) =>
          detail === null ? null : (
            <Button
              text="Review in a new session"
              accent="neutral"
              variant="tonal"
              size="sm"
            />
          ),
        renderBelowHeader: (_ref, detail) =>
          detail === null ? null : (
            <View className="flex-row flex-wrap items-center gap-xs">
              <Text className="text-sm text-muted">Task</Text>
              <Text className="font-body-bold text-sm">
                Storefront cart totals
              </Text>
              <Button
                text="Open task"
                accent="neutral"
                variant="tonal"
                size="sm"
              />
            </View>
          ),
      }}
    />
  ),
};

export const SummaryWhileLoadingStory: Story = {
  name: "PullRequestScreen Summary while loading",
  render: () => (
    <ScreenCase loading summary={fixtures.summary} initialTab="timeline" />
  ),
};

export const ReviewflowCopyWhileReadingStory: Story = {
  name: "PullRequestScreen reviewflow's copy while GitHub is read",
  render: () => (
    <ScreenCase
      detail={{
        ...fixtures.detail,
        source: "reviewflow",
        pullRequest: { ...fixtures.detail.pullRequest, body: "" },
      }}
      initialTab="review"
    />
  ),
};

const onMerge = fn<(edit: PullRequestEdit) => void>();

/** a review started on a head the pull request has left */
const draftsOnOlderHead: DraftStore = {
  retentionDays: 14,
  read: (key) =>
    key.endsWith("review")
      ? {
          comments: [],
          composer: null,
          pinned: { head: "0".repeat(40), base: fixtures.baseSha },
        }
      : undefined,
  write: () => {},
  remove: () => {},
};

export const MergeAfterPushStory: Story = {
  name: "PullRequestScreen Conversation, merge confirmed after a push",
  render: () => (
    <ScreenCase
      initialTab="timeline"
      draftStore={draftsOnOlderHead}
      detail={{
        ...fixtures.detail,
        pullRequest: {
          ...fixtures.detail.pullRequest,
          mergeState: "clean",
          mergeMethods: ["squash"],
        },
      }}
      onEdit={onMerge}
    />
  ),
  play: async ({ canvasElement }) => {
    onMerge.mockClear();
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(
      await canvas.findByRole("button", { name: "Squash and merge" }),
    );
    const dialog = within(
      await page.findByRole("alertdialog", {
        name: "Merge this pull request?",
      }),
    );
    await waitFor(() =>
      expect(
        dialog.getByText(/New commits were pushed since the diff was shown\./),
      ).toBeVisible(),
    );
    await userEvent.click(
      dialog.getByRole("button", { name: "Squash and merge" }),
    );
    await waitFor(() =>
      expect(onMerge).toHaveBeenCalledWith({
        kind: "merge",
        method: "squash",
        expectedHeadSha: fixtures.headSha,
        commitMessage: fixtures.detail.pullRequest.mergeCommitMessages.squash,
      }),
    );
  },
};

const reviewflowMessage = {
  title: "feat(cart): cache the totals per session (#482)",
  body: "Closes #480",
};

const preparedByReviewflow = {
  pr: {
    ...fixtures.reviewflowPr,
    autoMergeCommitMessage: reviewflowMessage,
  },
};

const mergeableDetail = {
  ...fixtures.detail,
  pullRequest: {
    ...fixtures.detail.pullRequest,
    mergeState: "clean" as const,
    mergeMethods: ["squash" as const, "merge" as const],
  },
};

/** Opens the confirmation of the merge button labelled `name`. */
const openMergeDialog = async (canvasElement: HTMLElement, name: string) => {
  onMerge.mockClear();
  await userEvent.click(
    await within(canvasElement).findByRole("button", { name }),
  );
  return within(
    await within(canvasElement.ownerDocument.body).findByRole("alertdialog", {
      name: "Merge this pull request?",
    }),
  );
};

type MergeDialog = Awaited<ReturnType<typeof openMergeDialog>>;

const expectMessage = async (
  dialog: MergeDialog,
  { title, body }: { title: string; body: string },
) => {
  await waitFor(() =>
    expect(dialog.getByRole("textbox", { name: "Commit message" })).toHaveValue(
      title,
    ),
  );
  await expect(
    dialog.getByRole("textbox", { name: "Extended description" }),
  ).toHaveValue(body);
};

const confirmMerge = async (
  dialog: MergeDialog,
  name: string,
  method: "merge" | "squash",
  commitMessage: { title: string; body: string },
) => {
  // the dialog fades in
  await waitFor(() =>
    expect(dialog.getByRole("button", { name })).toBeVisible(),
  );
  await userEvent.click(dialog.getByRole("button", { name }));
  await waitFor(() =>
    expect(onMerge).toHaveBeenCalledWith({
      kind: "merge",
      method,
      expectedHeadSha: fixtures.headSha,
      commitMessage,
    }),
  );
};

export const MergeWithReviewflowMessageStory: Story = {
  name: "PullRequestScreen Conversation, squash with reviewflow's message",
  render: () => (
    <ScreenCase
      initialTab="timeline"
      detail={mergeableDetail}
      reviewflowPr={preparedByReviewflow}
      onEdit={onMerge}
    />
  ),
  play: async ({ canvasElement }) => {
    const dialog = await openMergeDialog(canvasElement, "Squash and merge");
    await expectMessage(dialog, reviewflowMessage);
    await confirmMerge(dialog, "Squash and merge", "squash", reviewflowMessage);
  },
};

export const MergeCommitWithReviewflowStory: Story = {
  name: "PullRequestScreen Conversation, merge commit keeps GitHub's message",
  render: () => (
    <ScreenCase
      initialTab="timeline"
      detail={{
        ...mergeableDetail,
        pullRequest: {
          ...mergeableDetail.pullRequest,
          mergeMethods: ["merge"],
        },
      }}
      reviewflowPr={preparedByReviewflow}
      onEdit={onMerge}
    />
  ),
  play: async ({ canvasElement }) => {
    const { merge } = fixtures.detail.pullRequest.mergeCommitMessages;
    const dialog = await openMergeDialog(
      canvasElement,
      "Create a merge commit",
    );
    await expectMessage(dialog, merge);
    await confirmMerge(dialog, "Create a merge commit", "merge", merge);
  },
};

let reviewflowArrival = Promise.withResolvers<ReviewflowPrResponse>();

const renderReviewflowArriving = (): ReactElement => (
  <ScreenCase
    initialTab="timeline"
    detail={mergeableDetail}
    reviewflowPrArrival={reviewflowArrival.promise}
    onEdit={onMerge}
  />
);

const resetReviewflowArrival = (): void => {
  reviewflowArrival = Promise.withResolvers();
};

export const MergeReviewflowArrivingStory: Story = {
  name: "PullRequestScreen Conversation, reviewflow read while confirming a squash",
  beforeEach: resetReviewflowArrival,
  render: renderReviewflowArriving,
  play: async ({ canvasElement }) => {
    const dialog = await openMergeDialog(canvasElement, "Squash and merge");
    await expectMessage(
      dialog,
      fixtures.detail.pullRequest.mergeCommitMessages.squash,
    );
    reviewflowArrival.resolve(preparedByReviewflow);
    await expectMessage(dialog, reviewflowMessage);
    await confirmMerge(dialog, "Squash and merge", "squash", reviewflowMessage);
  },
};

export const MergeReviewflowArrivingAfterEditStory: Story = {
  name: "PullRequestScreen Conversation, reviewflow read after the message was edited",
  beforeEach: resetReviewflowArrival,
  render: renderReviewflowArriving,
  play: async ({ canvasElement }) => {
    const dialog = await openMergeDialog(canvasElement, "Squash and merge");
    const edited = { title: "feat: totals cache (#482)", body: "" };
    const title = dialog.getByRole("textbox", { name: "Commit message" });
    await userEvent.clear(title);
    await userEvent.type(title, edited.title);
    reviewflowArrival.resolve(preparedByReviewflow);
    // the screen behind has taken reviewflow's copy
    await reviewflowArrival.promise;
    await new Promise((resolve) => {
      setTimeout(resolve, 100);
    });
    await expectMessage(dialog, edited);
    await confirmMerge(dialog, "Squash and merge", "squash", edited);
  },
};

export const CommitSuggestionStory: Story = {
  name: "PullRequestScreen Conversation, a suggestion about to be committed",
  render: () => (
    <ScreenCase
      initialTab="timeline"
      detail={{
        ...fixtures.detail,
        pullRequest: {
          ...fixtures.detail.pullRequest,
          viewerCanApplySuggestion: true,
        },
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const [commit] = await canvas.findAllByRole("button", {
      name: "Commit suggestion",
    });
    await userEvent.click(commit!);
    const dialog = within(
      await page.findByRole("alertdialog", { name: "Commit this suggestion?" }),
    );
    await waitFor(() =>
      expect(dialog.getByText(/^const key = /)).toBeVisible(),
    );
  },
};
