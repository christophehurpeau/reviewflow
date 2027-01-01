import type { BoardFilters } from "@reviewflow/sdk";
import { defaultBoardFilters } from "@reviewflow/sdk";
import type { Meta, StoryObj } from "@storybook/react-native";
import { Button, ScreenScrollView, Text, View } from "alouette";
import type { JSX, ReactNode } from "react";
import { useState } from "react";
import { Pressable } from "react-native";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import { baseSha, detail, headSha } from "../stories/fixtures.ts";
import { BoardDataSourceProvider } from "./dataSource.ts";
import * as fixtures from "./fixtures.ts";
import type { MockBoardOptions, MockBoardUpdate } from "./mockDataSource.tsx";
import {
  FreshDoneActions,
  MockBoardSourceProvider,
  createLiveMockBoard,
  createMockBoardPullRequests,
} from "./mockDataSource.tsx";
import type { PullRequestBoardProps } from "./pull-request-board.tsx";
import { PullRequestBoard } from "./pull-request-board.tsx";

const meta = {
  component: PullRequestBoard,
  parameters: {
    componentSubtitle:
      "reviewflow's buckets of pull requests, as it sends them, behind a BoardDataSource",
  },
} satisfies Meta<typeof PullRequestBoard>;

export default meta;

const render = (
  options: MockBoardOptions = {},
  props: Partial<PullRequestBoardProps> = {},
): JSX.Element => (
  <MockBoardSourceProvider {...options}>
    <ScreenScrollView className="bg-screen">
      <View className="page-container py-l">
        <PullRequestBoard
          actions={<Button text="Open a pull request" size="sm" />}
          renderConnect={() => (
            <Button text="Connect reviewflow" accent="brand" />
          )}
          onOpenPullRequest={fn()}
          {...props}
        />
      </View>
    </ScreenScrollView>
  </MockBoardSourceProvider>
);

export const BoardStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Preview",
  render: () => render(),
};

export const LoadingStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Loading",
  render: () => render({ board: { value: null, reading: true } }),
};

export const ErrorStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Error",
  render: () =>
    render({
      board: { value: null, error: "reviewflow answered 502: bad gateway" },
    }),
};

export const NotConfiguredStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Not configured",
  render: () =>
    render({
      board: { value: null },
      status: fixtures.notConfiguredStatus,
    }),
};

export const EmptyStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Empty",
  render: () => render({ board: { value: fixtures.emptyBoardResponse } }),
};

export const OlderReviewflowStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Reviewflow that does not tell the actions",
  render: () =>
    render(
      { board: { value: fixtures.olderBoardResponse } },
      { onReviewChanges: fn() },
    ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findAllByRole("button", { name: /^Start review on / }),
    ).toHaveLength(2);
    for (const name of [/^Merge /, /^Re-request review on /]) {
      await expect(canvas.queryByRole("button", { name })).toBeNull();
    }
    for (const name of [/^Decline review on /, /^Open check /]) {
      await expect(canvas.queryByRole("link", { name })).toBeNull();
    }
  },
};

const onReviewChanges = fn();

export const ReviewChangesStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Review asked again after a decision",
  render: () =>
    render(
      { board: { value: fixtures.reRequestedBoardResponse } },
      { onReviewChanges },
    ),
  play: async ({ canvasElement }) => {
    onReviewChanges.mockClear();
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: /^Review changes on / }),
    );
    await expect(onReviewChanges).toHaveBeenCalledExactlyOnceWith(
      { ownerRepo: "christophehurpeau/storefront", number: 466 },
      { bucketKey: "re-requested-reviews", filters: defaultBoardFilters },
    );
    await expect(
      canvas.getByRole("link", { name: /^Decline review on / }),
    ).toHaveAttribute(
      "href",
      "https://reviewflow.example.com/decline-review?prId=pr-466",
    );
  },
};

const onEdit = fn();
const mockPullRequests = createMockBoardPullRequests({ onEdit });

export const MergeStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Merge confirmed in a dialog",
  render: () => render({ pullRequests: mockPullRequests }),
  play: async ({ canvasElement }) => {
    onEdit.mockClear();
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: /^Merge / }),
    );
    await expect(mockPullRequests.forget).toHaveBeenCalledWith({
      ownerRepo: "christophehurpeau/storefront",
      number: 455,
    });
    const dialog = within(await screen.findByRole("dialog"));
    await expect(
      dialog.getByText("Fix the rounding of discounts"),
    ).toBeInTheDocument();
    await expect(onEdit).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Merge" }));
    await expect(onEdit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: "merge", expectedHeadSha: headSha }),
    );
    await waitFor(async () => {
      await expect(screen.queryByRole("dialog")).toBeNull();
    });
  },
};

const pullRequestsWithChangesRequested = createMockBoardPullRequests({
  detail: {
    ...detail,
    pullRequest: {
      ...detail.pullRequest,
      requestedReviewers: [],
      reviews: [
        {
          author: "linus",
          state: "changesRequested",
          submittedAt: null,
          commitOid: baseSha,
        },
      ],
    },
  },
  onEdit,
});

export const RequestReviewStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Review asked again in a dialog",
  render: () => render({ pullRequests: pullRequestsWithChangesRequested }),
  play: async ({ canvasElement }) => {
    onEdit.mockClear();
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", { name: /^Re-request review on / }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    await expect(
      dialog.getByText("Paginate the order history"),
    ).toBeInTheDocument();
    await expect(
      dialog.getByText("A new review will be requested from @linus."),
    ).toBeInTheDocument();
    await expect(onEdit).not.toHaveBeenCalled();
    await userEvent.click(
      dialog.getByRole("button", { name: "Re-request review" }),
    );
    await expect(onEdit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ kind: "reviewers", add: ["linus"] }),
    );
    await waitFor(async () => {
      await expect(screen.queryByRole("dialog")).toBeNull();
    });
  },
};

interface FilteredBoardProps {
  initial: Partial<BoardFilters>;
  /** Hands a change back this long after it was made, as an app that keeps the filters in its url does. */
  appliedAfterMs?: number;
}

function FilteredBoard({
  initial,
  appliedAfterMs,
}: FilteredBoardProps): ReactNode {
  const [value, setValue] = useState<BoardFilters>({
    ...defaultBoardFilters,
    ...initial,
  });
  const onChange = (filters: BoardFilters): void => {
    if (appliedAfterMs === undefined) setValue(filters);
    else setTimeout(setValue, appliedAfterMs, filters);
  };
  return render({}, { filtering: { value, onChange } });
}

export const FiltersStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Filters",
  render: () => <FilteredBoard initial={{}} />,
};

export const FiltersNoMatchStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Filters without a match",
  render: () => <FilteredBoard initial={{ author: "nobody" }} />,
};

export const FiltersActiveStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Filters active",
  render: () => (
    <FilteredBoard
      initial={{
        search: "legacy",
        review: "requested",
        label: ":broom: cleanup",
      }}
    />
  ),
};

export const ClosedStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Closed",
  render: () => <FilteredBoard initial={{ state: "closed" }} />,
};

export const ReviewStartedStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Review started",
  render: () =>
    render({
      startedReviews: [
        { ownerRepo: "christophehurpeau/storefront", number: 482 },
      ],
    }),
};

export const ExtraSectionStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Buckets and extra section",
  render: () =>
    render(
      {},
      {
        extraSections: fixtures.extraSections,
        renderRowExtra: ({ pr }) => (
          <Text className="text-sm text-muted">{`Task for ${pr.headRef}`}</Text>
        ),
      },
    ),
};

export const ExtraSectionsOnlyStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Extra sections only",
  render: () =>
    render(
      { board: { value: { board: null, viewer: "grace" } } },
      { extraSections: fixtures.extraSections },
    ),
};

interface LiveEventButtonProps {
  label: string;
  onPress: () => void;
}

/**
 * Stands in for a live event of the data source. Not an alouette `Button`: a
 * press on one is a gesture, which applies the very board it is meant to feed.
 */
function LiveEventButton({ label, onPress }: LiveEventButtonProps): ReactNode {
  return (
    <Pressable
      role="button"
      className="rounded-xs bg-lowered px-xs py-xxs"
      onPress={onPress}
    >
      <Text className="text-xs">{label}</Text>
    </Pressable>
  );
}

const liveEvents = {
  move: "Live event: #455 gets changes requested",
  add: "Live event: a review is requested on #521",
  remove: "Live event: #482 is merged",
  readError: "Background read fails",
};

const readErrorMessage = "reviewflow answered 502: bad gateway";

interface LiveBoardProps {
  onOpenPullRequest: PullRequestBoardProps["onOpenPullRequest"];
  /** The board at first; the fixture board without it. */
  board?: MockBoardOptions["board"];
}

function LiveBoard({ onOpenPullRequest, board }: LiveBoardProps): ReactNode {
  // oxlint-disable-next-line react/hook-use-state -- one source per story, never replaced
  const [live] = useState(() => createLiveMockBoard({ board }));
  const pushOnPress = (update: MockBoardUpdate) => (): void => {
    live.push(update);
  };

  return (
    <FreshDoneActions>
      <BoardDataSourceProvider value={live.source}>
        <ScreenScrollView className="bg-screen">
          <View className="page-container gap-l py-l">
            <View className="flex-row flex-wrap gap-xs">
              <LiveEventButton
                label={liveEvents.move}
                onPress={pushOnPress(fixtures.withPrMovedBucket)}
              />
              <LiveEventButton
                label={liveEvents.add}
                onPress={pushOnPress(fixtures.withPrAdded)}
              />
              <LiveEventButton
                label={liveEvents.remove}
                onPress={pushOnPress(fixtures.withPrRemoved)}
              />
              <LiveEventButton
                label={liveEvents.readError}
                onPress={() => {
                  live.pushError(readErrorMessage);
                }}
              />
            </View>
            <PullRequestBoard onOpenPullRequest={onOpenPullRequest} />
          </View>
        </ScreenScrollView>
      </BoardDataSourceProvider>
    </FreshDoneActions>
  );
}

type Canvas = ReturnType<typeof within>;

const rowLabel = /^Open christophehurpeau\/storefront#(\d+) /;

const rowsOf = (canvas: Canvas): HTMLElement[] =>
  canvas.getAllByLabelText(rowLabel);

const rowNumbers = (canvas: Canvas): string[] =>
  rowsOf(canvas).map(
    (row) => rowLabel.exec(row.getAttribute("aria-label") ?? "")?.[1] ?? "",
  );

const rowTops = (canvas: Canvas): number[] =>
  rowsOf(canvas).map((row) => Math.round(row.getBoundingClientRect().top));

const rowOf = (canvas: Canvas, number: string): HTMLElement => {
  const row = rowsOf(canvas).find((candidate) =>
    candidate.getAttribute("aria-label")?.includes(`#${number} `),
  );
  if (row === undefined) throw new Error(`No row for #${number}`);
  return row;
};

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/** A live event is the data source's, never a gesture: no pointer, no press. */
const pushLiveEvent = (canvas: Canvas, label: string): void => {
  canvas.getByRole("button", { name: label }).click();
};

/** Waits out the notice's fade-in. */
const expectNotice = async (canvas: Canvas, label: string): Promise<void> => {
  const notice = await canvas.findByRole("button", { name: label });
  await waitFor(async () => {
    await expect(notice).toBeVisible();
  });
};

const shownAtFirst = ["482", "490", "455", "471", "500", "503"];

export const LiveUpdatesStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Live updates held under the pointer",
  render: () => <LiveBoard onOpenPullRequest={fn()} />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await waitFor(async () => {
      await expect(rowNumbers(canvas)).toEqual(shownAtFirst);
    });

    await step("hovering the board holds it", async () => {
      await userEvent.hover(rowOf(canvas, "471"));
    });
    const topsAtFirst = rowTops(canvas);

    await step(
      "a pull request changing bucket is announced and moves no row",
      async () => {
        pushLiveEvent(canvas, liveEvents.move);
        // one row leaves "Ready to merge", another arrives in "Changes requested"
        await expectNotice(canvas, "2 updates");
        await expect(rowNumbers(canvas)).toEqual(shownAtFirst);
        await expect(rowTops(canvas)).toEqual(topsAtFirst);
        await expect(rowOf(canvas, "455").closest("[inert]")).not.toBeNull();
        await expect(canvas.getByText("Ready to merge")).toBeVisible();
      },
    );

    await step("an added and a removed pull request too", async () => {
      pushLiveEvent(canvas, liveEvents.add);
      pushLiveEvent(canvas, liveEvents.remove);
      await expectNotice(canvas, "4 updates");
      await expect(rowNumbers(canvas)).toEqual(shownAtFirst);
      await expect(rowTops(canvas)).toEqual(topsAtFirst);
    });

    await step("pressing the notice applies them", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "4 updates" }));
      await waitFor(async () => {
        await expect(rowNumbers(canvas)).toEqual([
          "521",
          "490",
          "455",
          "471",
          "500",
          "503",
        ]);
      });
      await expect(rowOf(canvas, "455").closest("[inert]")).toBeNull();
      await expect(canvas.queryByText("Ready to merge")).toBeNull();
      await waitFor(async () => {
        await expect(
          canvas.queryByRole("button", { name: "4 updates" }),
        ).toBeNull();
      });
    });
  },
};

const openPullRequest = fn();

export const PressHeldRowStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Press on a row while a change is held",
  render: () => <LiveBoard onOpenPullRequest={openPullRequest} />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    openPullRequest.mockClear();
    await waitFor(async () => {
      await expect(rowNumbers(canvas)).toEqual(shownAtFirst);
    });

    await step("a row arriving above is held back", async () => {
      await userEvent.hover(rowOf(canvas, "490"));
      pushLiveEvent(canvas, liveEvents.add);
      await expectNotice(canvas, "1 update");
      await expect(rowNumbers(canvas)).toEqual(shownAtFirst);
    });

    await step("the press opens the row aimed at", async () => {
      await userEvent.click(rowOf(canvas, "490"));
      await expect(openPullRequest).toHaveBeenCalledTimes(1);
      await expect(openPullRequest).toHaveBeenCalledWith(
        { ownerRepo: "christophehurpeau/storefront", number: 490 },
        { bucketKey: "requested-reviews", filters: defaultBoardFilters },
      );
    });

    await step(
      "the press being a gesture, the change then applies",
      async () => {
        await waitFor(async () => {
          await expect(rowNumbers(canvas)).toEqual(["521", ...shownAtFirst]);
        });
      },
    );
  },
};

export const ReadErrorHeldStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Read error held under the pointer",
  render: () => <LiveBoard onOpenPullRequest={fn()} />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    await waitFor(async () => {
      await expect(rowNumbers(canvas)).toEqual(shownAtFirst);
    });

    await step("a read failing in the background is held back", async () => {
      await userEvent.hover(rowOf(canvas, "490"));
      const tops = rowTops(canvas);
      pushLiveEvent(canvas, liveEvents.readError);
      await expectNotice(canvas, "1 update");
      await expect(canvas.queryByText(readErrorMessage)).toBeNull();
      await expect(rowTops(canvas)).toEqual(tops);
    });

    await step("pressing the notice shows it above the rows", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "1 update" }));
      await expect(await canvas.findByText(readErrorMessage)).toBeVisible();
      await expect(rowNumbers(canvas)).toEqual(shownAtFirst);
    });
  },
};

export const FirstReadErrorStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard First read failing under the pointer",
  render: () => <LiveBoard board={{ value: null }} onOpenPullRequest={fn()} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.hover(
      await canvas.findByRole("status", { name: "Loading pull requests" }),
    );
    pushLiveEvent(canvas, liveEvents.readError);
    // no row to keep still: the error does not wait behind a notice
    await expect(await canvas.findByText(readErrorMessage)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "1 update" })).toBeNull();
  },
};

const filtersAppliedAfterMs = 100;

export const FiltersInUrlStory: StoryObj<typeof PullRequestBoard> = {
  name: "PullRequestBoard Filters handed back late, as from a url",
  render: () => (
    <FilteredBoard initial={{}} appliedAfterMs={filtersAppliedAfterMs} />
  ),
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);
    const search = await canvas.findByLabelText<HTMLInputElement>(
      "Search pull requests",
    );

    await step(
      "the text typed stays while its filter is on its way",
      async () => {
        await userEvent.type(search, "legacy");
        const shown = new Set<string>();
        const until = Date.now() + 300 + filtersAppliedAfterMs * 3;
        while (Date.now() < until) {
          shown.add(search.value);
          await wait(10);
        }
        await expect([...shown]).toEqual(["legacy"]);
        await expect(search).toHaveFocus();
        await waitFor(async () => {
          await expect(rowNumbers(canvas)).toEqual(["490"]);
        });
      },
    );

    await step("a change from outside still replaces the text", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
      await waitFor(async () => {
        await expect(search).toHaveValue("");
      });
      await waitFor(async () => {
        await expect(rowNumbers(canvas)).toEqual(shownAtFirst);
      });
    });
  },
};
