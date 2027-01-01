import type { PullRequestDetail, ReviewflowBoardPr } from "@reviewflow/sdk";
import type { Meta, StoryObj } from "@storybook/react-native";
import { ScreenScrollView, View } from "alouette";
import type { ReactNode } from "react";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import type { PullRequestConfirmDataSource } from "../components/use-pull-request-to-confirm.ts";
import { baseSha, detail, headSha } from "../stories/fixtures.ts";
import { BoardDataSourceProvider } from "./dataSource.ts";
import * as fixtures from "./fixtures.ts";
import type { LiveMockBoard, MockBoardUpdate } from "./mockDataSource.tsx";
import {
  FreshDoneActions,
  createLiveMockBoard,
  createMockBoardPullRequests,
} from "./mockDataSource.tsx";
import { PullRequestBoard } from "./pull-request-board.tsx";

let live: LiveMockBoard;
const edit = fn<PullRequestConfirmDataSource["edit"]>();

const mockBoard = (overrides: Partial<PullRequestDetail>): void => {
  edit.mockReset();
  edit.mockResolvedValue({ edited: "merge", followUpError: null });
  const pullRequests = createMockBoardPullRequests({
    detail: {
      ...detail,
      pullRequest: {
        ...detail.pullRequest,
        reviewDecision: null,
        requestedReviewers: [],
        reviews: [],
        ...overrides,
      },
    },
  });
  live = createLiveMockBoard({
    pullRequests: {
      ...pullRequests,
      useDataSource: (options) => ({
        ...pullRequests.useDataSource(options),
        edit,
      }),
    },
  });
};

interface LiveBoardProps {
  lifetimeMs?: number;
}

function LiveBoard({ lifetimeMs }: LiveBoardProps): ReactNode {
  return (
    <FreshDoneActions lifetimeMs={lifetimeMs}>
      <BoardDataSourceProvider value={live.source}>
        <ScreenScrollView className="bg-screen">
          <View className="page-container py-l">
            <PullRequestBoard onOpenPullRequest={fn()} />
          </View>
        </ScreenScrollView>
      </BoardDataSourceProvider>
    </FreshDoneActions>
  );
}

const meta = {
  title: "board/done-actions",
  component: LiveBoard,
  parameters: {
    componentSubtitle: "What was just done, shown before reviewflow lists it",
  },
} satisfies Meta<typeof LiveBoard>;

export default meta;

type Story = StoryObj<typeof LiveBoard>;

const approved = { number: 455, title: "Fix the rounding of discounts" };
const toAskAgain = { number: 471, title: "Paginate the order history" };
const reviewsAsked = { number: 490, title: "Drop the legacy checkout route" };

const withBuckets =
  (
    change: (
      prs: ReviewflowBoardPr[],
      bucketKey: string,
    ) => ReviewflowBoardPr[],
  ): MockBoardUpdate =>
  ({ board, ...response }) => ({
    ...response,
    board: board && {
      ...board,
      groups: board.groups.map((group) => ({
        ...group,
        buckets: group.buckets.map((bucket) => ({
          ...bucket,
          prs: change(bucket.prs, bucket.key),
        })),
      })),
    },
  });

/** a live event changes the row where it is, before the board is read again */
const changeRow = (
  number: number,
  changes: Partial<ReviewflowBoardPr>,
): MockBoardUpdate =>
  withBuckets((prs) =>
    prs.map((pr) => (pr.number === number ? { ...pr, ...changes } : pr)),
  );

const onlyChangesRequested = (
  change: (prs: ReviewflowBoardPr[]) => ReviewflowBoardPr[],
): MockBoardUpdate =>
  withBuckets((prs, bucketKey) =>
    bucketKey === "changes-requested" ? change(prs) : prs,
  );

const changesRequestedPr = fixtures.boardResponse
  .board!.groups.flatMap(({ buckets }) => buckets.flatMap(({ prs }) => prs))
  .find(({ number }) => number === toAskAgain.number)!;

const rendered = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 100);
  });

const findRow = ({ number }: { number: number }): Promise<HTMLElement> =>
  screen.findByLabelText(
    new RegExp(`^Open christophehurpeau/storefront#${String(number)} `),
  );
const expectGone = async ({ title }: { title: string }): Promise<void> => {
  await waitFor(async () => {
    await expect(screen.queryByText(title)).toBeNull();
  });
};
const expectButtonGone = async (name: RegExp): Promise<void> => {
  await waitFor(async () => {
    await expect(screen.queryByRole("button", { name })).toBeNull();
  });
};

/** `inRow`, then the button of the dialog it opens */
const confirm = async (inRow: RegExp, inDialog: string): Promise<void> => {
  await userEvent.click(await screen.findByRole("button", { name: inRow }));
  const dialog = within(await screen.findByRole("dialog"));
  await expect(edit).not.toHaveBeenCalled();
  await userEvent.click(await dialog.findByRole("button", { name: inDialog }));
};

const requestedBy = (author: string, commitOid: string) => ({
  author,
  state: "changesRequested" as const,
  submittedAt: null,
  commitOid,
});

export const ReviewAskedAgainStory: Story = {
  name: "Done actions Review asked again, under the pointer",
  beforeEach: () => {
    mockBoard({ reviews: [requestedBy("ada", baseSha)] });
  },
  play: async ({ step }) => {
    const answer =
      Promise.withResolvers<
        Awaited<ReturnType<PullRequestConfirmDataSource["edit"]>>
      >();
    edit.mockReturnValue(answer.promise);

    await step(
      "held once the press no longer lets the board move",
      async () => {
        await confirm(/^Re-request review /, "Re-request review");
        await userEvent.hover(await findRow(reviewsAsked));
        await new Promise((resolve) => {
          setTimeout(resolve, 2700);
        });
        await expect(await findRow(toAskAgain)).toBeInTheDocument();
      },
    );

    await step("the row leaves as soon as GitHub answered", async () => {
      answer.resolve({ edited: "reviewers", followUpError: null });
      await expectGone(toAskAgain);
      await expect(screen.queryByText("Changes requested")).toBeNull();
    });

    await step("it stays away while the board did not move it", async () => {
      live.push(
        changeRow(toAskAgain.number, {
          changesRequestedBy: [],
          reRequestedReviewers: ["ada"],
        }),
      );
      await rendered();
      await expect(screen.queryByText(toAskAgain.title)).toBeNull();
    });

    await step("gone from the board, then back, it shows", async () => {
      live.push(onlyChangesRequested(() => []));
      await rendered();
      live.push(onlyChangesRequested(() => [changesRequestedPr]));
      await userEvent.unhover(await findRow(reviewsAsked));
      await expect(await findRow(toAskAgain)).toBeInTheDocument();
      await expect(
        await screen.findByRole("button", { name: /^Re-request review / }),
      ).toBeInTheDocument();
    });
  },
};

export const SomeoneRemainsStory: Story = {
  name: "Done actions Review asked again, someone else still requesting changes",
  beforeEach: () => {
    mockBoard({
      reviews: [requestedBy("ada", baseSha), requestedBy("linus", headSha)],
    });
    live.push(
      changeRow(toAskAgain.number, { changesRequestedBy: ["ada", "linus"] }),
    );
  },
  play: async () => {
    await confirm(/^Re-request review /, "Re-request review");
    await expectButtonGone(/^Re-request review /);
    await expect(await findRow(toAskAgain)).toBeInTheDocument();
  },
};

export const MergedStory: Story = {
  name: "Done actions Merged",
  beforeEach: () => {
    mockBoard({ mergeState: "clean" });
    live.push(
      withBuckets((prs, bucketKey) =>
        bucketKey === "ready-to-merge"
          ? [...prs, { ...changesRequestedPr, id: "another-approved" }]
          : prs,
      ),
    );
  },
  play: async () => {
    await expect(await screen.findByText("Showing 2 of 4")).toBeVisible();
    await confirm(/^Merge /, "Merge");
    await expectGone(approved);
    await expect(await screen.findByText("Showing 1 of 3")).toBeVisible();
  },
};

export const AutoMergeStory: Story = {
  name: "Done actions Auto-merge enabled from the merge dialog",
  beforeEach: () => {
    mockBoard({ mergeState: "blocked", viewerCanEnableAutoMerge: true });
  },
  play: async () => {
    await confirm(/^Merge /, "Enable auto-merge");
    await expectButtonGone(/^Merge /);
    await expect(await findRow(approved)).toBeInTheDocument();
  },
};

export const NoNewsStory: Story = {
  name: "Done actions No news from reviewflow",
  args: { lifetimeMs: 1500 },
  beforeEach: () => {
    mockBoard({ mergeState: "clean" });
  },
  play: async () => {
    await confirm(/^Merge /, "Merge");
    await expectGone(approved);
    await waitFor(
      async () => {
        await expect(await findRow(approved)).toBeInTheDocument();
      },
      { timeout: 4000 },
    );
  },
};
