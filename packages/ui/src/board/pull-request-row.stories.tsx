import type { Meta, StoryObj } from "@storybook/react-native";
import { ScreenScrollView, Text, View } from "alouette";
import { expect, fn, userEvent, within } from "storybook/test";
import { Story } from "../stories/Story.tsx";
import { boardResponse } from "./fixtures.ts";
import { PullRequestRow } from "./pull-request-row.tsx";

const meta = {
  component: PullRequestRow,
  parameters: {
    componentSubtitle: "One pull request of a reviewflow bucket",
  },
} satisfies Meta<typeof PullRequestRow>;

export default meta;

const groups = boardResponse.board?.groups ?? [];
const prs = groups.flatMap((group) =>
  group.buckets.flatMap((bucket) =>
    bucket.prs.map((pr) => ({
      pr,
      bucketKey: bucket.key,
      groupKey: group.key,
    })),
  ),
);

const declineHref = "https://reviewflow.example.com/decline-review?prId=pr-482";
const withFailedChecks = prs.find(({ pr }) => pr.number === 471)!;
const withUnsafeCheck = {
  ...withFailedChecks,
  pr: {
    ...withFailedChecks.pr,
    failedChecksAndStatuses: [
      { name: "unit tests", url: "data:text/html,unit" },
    ],
  },
};

const onPressRow = fn();
const onReviewChanges = fn();
const onMerge = fn();
const onRequestReview = fn();

export const RowStory: StoryObj<typeof PullRequestRow> = {
  name: "PullRequestRow Preview",
  render: () => (
    <ScreenScrollView className="bg-screen" contentContainerClassName="p-l">
      <PullRequestRow row={prs[0]!} viewer="grace" onOpenPullRequest={fn()} />
    </ScreenScrollView>
  ),
};

export const RowVariantsStory: StoryObj<typeof PullRequestRow> = {
  name: "PullRequestRow Variants",
  render: () => (
    <Story>
      {prs.map((row) => (
        <Story.Section
          key={row.pr.id}
          title={`${row.bucketKey} #${String(row.pr.number)}`}
        >
          <PullRequestRow
            row={row}
            viewer="grace"
            renderRowExtra={
              row.pr.number === 482
                ? () => <Text className="text-xs text-muted">extra slot</Text>
                : undefined
            }
            onOpenPullRequest={fn()}
          />
        </Story.Section>
      ))}
      <Story.Section title="with the Start review button">
        <PullRequestRow
          row={prs[0]!}
          viewer="grace"
          onOpenPullRequest={fn()}
          onStartReview={fn(() => Promise.resolve())}
        />
      </Story.Section>
      <Story.Section title="Start review refused by GitHub">
        <PullRequestRow
          row={prs[0]!}
          viewer="grace"
          onOpenPullRequest={fn()}
          onStartReview={fn(() =>
            Promise.reject(new Error("Can not review this pull request")),
          )}
        />
      </Story.Section>
      <Story.Section title="a failed check whose url is not a web page's">
        <PullRequestRow
          row={withUnsafeCheck}
          viewer="grace"
          onOpenPullRequest={fn()}
        />
      </Story.Section>
      <Story.Section title="Merge">
        <PullRequestRow
          row={prs[2]!}
          viewer="grace"
          onOpenPullRequest={fn()}
          onMerge={fn()}
        />
      </Story.Section>
      <Story.Section title="Re-request review">
        <PullRequestRow
          row={withFailedChecks}
          viewer="grace"
          onOpenPullRequest={fn()}
          onRequestReview={fn()}
        />
      </Story.Section>
      <Story.Section title="Decline alone">
        <PullRequestRow
          row={prs[0]!}
          viewer="grace"
          declineHref={declineHref}
          onOpenPullRequest={fn()}
        />
      </Story.Section>
    </Story>
  ),
};

export const RowActionsStory: StoryObj<typeof PullRequestRow> = {
  name: "PullRequestRow Actions keep the press of the row",
  render: () => (
    <Story>
      <PullRequestRow
        row={prs[0]!}
        viewer="grace"
        declineHref={declineHref}
        onOpenPullRequest={onPressRow}
        onReviewChanges={onReviewChanges}
      />
      <PullRequestRow
        row={prs[2]!}
        viewer="grace"
        onOpenPullRequest={onPressRow}
        onMerge={onMerge}
      />
      <PullRequestRow
        row={withFailedChecks}
        viewer="grace"
        onOpenPullRequest={onPressRow}
        onRequestReview={onRequestReview}
      />
    </Story>
  ),
  play: async ({ canvasElement }) => {
    for (const mock of [
      onPressRow,
      onReviewChanges,
      onMerge,
      onRequestReview,
    ]) {
      mock.mockClear();
    }
    const canvas = within(canvasElement);

    await userEvent.click(
      await canvas.findByRole("button", { name: /^Review changes on / }),
    );
    await expect(onReviewChanges).toHaveBeenCalledExactlyOnceWith({
      ownerRepo: "christophehurpeau/storefront",
      number: 482,
    });
    await userEvent.click(canvas.getByRole("button", { name: /^Merge / }));
    await expect(onMerge).toHaveBeenCalledOnce();
    await userEvent.click(
      canvas.getByRole("button", { name: /^Re-request review on / }),
    );
    await expect(onRequestReview).toHaveBeenCalledOnce();

    await expect(
      canvas.queryByRole("link", { name: "Open check license" }),
    ).toBeNull();
    const decline = canvas.getByRole("link", { name: /^Decline review on / });
    await expect(decline).toHaveAttribute("href", declineHref);
    for (const link of [
      decline,
      canvas.getByRole("link", { name: "Open check unit tests" }),
    ]) {
      await expect(link).toHaveAttribute("target", "_blank");
      // the press is what is tested, not the navigation
      link.addEventListener("click", (event) => {
        event.preventDefault();
      });
      await userEvent.click(link);
    }

    await expect(onPressRow).not.toHaveBeenCalled();
  },
};

const narrowWidth = 320;

export const NarrowRowStory: StoryObj<typeof PullRequestRow> = {
  name: "PullRequestRow Two actions in a row as wide as a phone's",
  render: () => (
    <Story>
      <View style={{ width: narrowWidth }} className="gap-xs">
        <PullRequestRow
          row={prs[0]!}
          viewer="grace"
          declineHref={declineHref}
          onOpenPullRequest={fn()}
          onStartReview={fn(() => Promise.resolve())}
        />
        <PullRequestRow
          row={prs[1]!}
          viewer="grace"
          declineHref={declineHref}
          onOpenPullRequest={fn()}
          onReviewChanges={fn()}
        />
      </View>
    </Story>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const [name, number] of [
      ["Start review", 482],
      ["Review changes", 490],
    ] as const) {
      const pullRequest = `christophehurpeau/storefront#${String(number)}`;
      const row = canvas
        .getByLabelText(new RegExp(`^Open ${pullRequest} `))
        .getBoundingClientRect();
      const main = canvas
        .getByRole("button", { name: `${name} on ${pullRequest}` })
        .getBoundingClientRect();
      const decline = canvas
        .getByRole("link", { name: `Decline review on ${pullRequest}` })
        .getBoundingClientRect();
      await expect(row.width).toBeLessThanOrEqual(narrowWidth);
      await expect(Math.round(decline.top)).toBe(Math.round(main.top));
      await expect(decline.right).toBeLessThanOrEqual(row.right);
    }
  },
};
