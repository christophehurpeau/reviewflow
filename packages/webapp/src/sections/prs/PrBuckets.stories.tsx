import type { MyPrsList, PrBucket, PrSummary } from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { ListHoldScope, ScreenScrollView, Text, View } from "alouette";
import type { ComponentProps, ReactNode } from "react";
import { useState } from "react";
import { Pressable } from "react-native";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { PrBuckets } from "./PrBuckets.tsx";
import { buildPr, currentUser, loaded, loading } from "./prBucketFixtures.ts";
import type { PrBucketResource } from "./prBucketRows.ts";

type Feed = Record<PrBucket, PrSummary[]>;

const renameRepository: PrSummary = {
  ...buildPr(420, "Rename a repository", "chris"),
  canEnableAutoMerge: true,
  autoMergeSkipCi: "available",
};
const secondWebhookQueue = buildPr(430, "Try a second webhook queue");

const initialFeed: Feed = {
  "re-requested-reviews": [],
  "requested-reviews": [
    buildPr(412, "Fix flaky worker retry loop"),
    buildPr(415, "Scope the slack home sweep to its own org"),
  ],
  "ready-to-merge": [],
  "changes-requested": [],
  "opened-missing-review-request": [],
  drafts: [buildPr(425, "Rotate the personal tokens", "chris")],
  "waiting-for-review": [renameRepository],
};

const loadedBuckets = (feed: Feed): Record<PrBucket, PrBucketResource> => ({
  "re-requested-reviews": loaded(feed["re-requested-reviews"]),
  "requested-reviews": loaded(feed["requested-reviews"]),
  "ready-to-merge": loaded(feed["ready-to-merge"]),
  "changes-requested": loaded(feed["changes-requested"]),
  "opened-missing-review-request": loaded(
    feed["opened-missing-review-request"],
  ),
  drafts: loaded(feed.drafts),
  "waiting-for-review": loaded(feed["waiting-for-review"]),
});

const loadingBuckets: Record<PrBucket, PrBucketResource> = {
  "re-requested-reviews": loading,
  "requested-reviews": loading,
  "ready-to-merge": loading,
  "changes-requested": loading,
  "opened-missing-review-request": loading,
  drafts: loading,
  "waiting-for-review": loading,
};

interface BucketsFrameProps {
  prsByBucket: Record<PrBucket, PrBucketResource>;
  /** above the buckets and outside their scope, as the screen's filters are */
  children?: ReactNode;
  onSelectPr?: (pr: PrSummary, bucket: MyPrsList) => void;
  onReviewChanges?: ComponentProps<typeof PrBuckets>["onReviewChanges"];
  onOpenDialog?: ComponentProps<typeof PrBuckets>["onOpenDialog"];
}

function BucketsFrame({
  prsByBucket,
  children,
  onSelectPr = fn(),
  onReviewChanges = fn(),
  onOpenDialog = fn(),
}: BucketsFrameProps): ReactNode {
  return (
    <ScreenScrollView
      className="bg-screen"
      contentContainerClassName="gap-l p-l"
    >
      {children}
      <ListHoldScope>
        <PrBuckets
          prsByBucket={prsByBucket}
          pending={false}
          filters={{}}
          currentUser={currentUser}
          onSelectPr={onSelectPr}
          onStartReview={fn(() => Promise.resolve())}
          onReviewChanges={onReviewChanges}
          onEnableAutoMerge={fn(() => Promise.resolve())}
          onOpenDialog={onOpenDialog}
        />
      </ListHoldScope>
    </ScreenScrollView>
  );
}

interface FeedButtonProps {
  label: string;
  onPress: () => void;
}

/**
 * Stands in for the server. Not an alouette `Button`: a press on one is a
 * gesture, which applies the very list it is meant to feed.
 */
function FeedButton({ label, onPress }: FeedButtonProps): ReactNode {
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

function LiveBuckets(): ReactNode {
  const [feed, setFeed] = useState(initialFeed);

  return (
    <BucketsFrame prsByBucket={loadedBuckets(feed)}>
      <View className="flex-row flex-wrap gap-xs">
        <FeedButton
          label="Approve #420"
          onPress={() => {
            setFeed((current) => ({
              ...current,
              "waiting-for-review": [],
              "ready-to-merge": [renameRepository],
            }));
          }}
        />
        <FeedButton
          label="Request a review on #430"
          onPress={() => {
            setFeed((current) => ({
              ...current,
              "requested-reviews": [
                secondWebhookQueue,
                ...current["requested-reviews"],
              ],
            }));
          }}
        />
        <FeedButton
          label="Close #415"
          onPress={() => {
            setFeed((current) => ({
              ...current,
              "requested-reviews": current["requested-reviews"].filter(
                (pr) => pr.number !== 415,
              ),
            }));
          }}
        />
      </View>
    </BucketsFrame>
  );
}

const meta = {
  component: PrBuckets,
  parameters: {
    componentSubtitle:
      "The open pull requests under their two groups, held still under the pointer",
  },
} satisfies Meta<typeof PrBuckets>;

export default meta;

export const PreviewStory: StoryObj<typeof PrBuckets> = {
  name: "PrBuckets Preview",
  render: () => <BucketsFrame prsByBucket={loadedBuckets(initialFeed)} />,
};

export const LoadingStory: StoryObj<typeof PrBuckets> = {
  name: "PrBuckets Loading",
  render: () => <BucketsFrame prsByBucket={loadingBuckets} />,
};

const onSelectRow = fn();
const onOpenRowDialog = fn();
const readyPr: PrSummary = {
  ...buildPr(431, "Merge from the board", currentUser.login),
  reviewState: "approved",
  approvedBy: [{ id: 9, login: "frank" }],
  isReadyToMerge: true,
  canEnableAutoMerge: true,
};

export const ReadyToMergeStory: StoryObj<typeof PrBuckets> = {
  name: "PrBuckets Ready to merge",
  render: () => (
    <BucketsFrame
      prsByBucket={loadedBuckets({
        ...initialFeed,
        "ready-to-merge": [
          readyPr,
          {
            ...readyPr,
            ...buildPr(432, "Bump the worker image"),
            assignees: [{ id: currentUser._id, login: currentUser.login }],
            isReadyToMerge: true,
          },
          {
            ...readyPr,
            ...buildPr(433, "Retry the label sync", currentUser.login),
            checks: {
              conclusion: "in-progress",
              runningCount: 2,
              failedNames: [],
            },
            isReadyToMerge: true,
            canEnableAutoMerge: true,
          },
        ],
      })}
      onSelectPr={onSelectRow}
      onOpenDialog={onOpenRowDialog}
    />
  ),
  play: async ({ canvasElement }) => {
    onSelectRow.mockClear();
    onOpenRowDialog.mockClear();
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Merge reviewflow/reviewflow#431",
      }),
    );
    await expect(
      canvas.getAllByRole("button", { name: /^Merge / }),
    ).toHaveLength(2);
    await expect(onOpenRowDialog).toHaveBeenCalledExactlyOnceWith(
      "merge",
      readyPr,
      "ready-to-merge",
    );
    await expect(onSelectRow).not.toHaveBeenCalled();
  },
};

const pushedSincePr: PrSummary = {
  ...buildPr(434, "Keep the worker logs", currentUser.login),
  reviewState: "changesRequested",
  changesRequestedBy: [{ id: 9, login: "frank" }],
  reviewersToAskAgain: [{ id: 9, login: "frank" }],
};

export const ChangesRequestedStory: StoryObj<typeof PrBuckets> = {
  name: "PrBuckets Changes requested",
  render: () => (
    <BucketsFrame
      prsByBucket={loadedBuckets({
        ...initialFeed,
        "changes-requested": [
          pushedSincePr,
          {
            ...buildPr(435, "Nothing pushed since", currentUser.login),
            reviewState: "changesRequested",
            changesRequestedBy: pushedSincePr.changesRequestedBy,
          },
        ],
      })}
      onSelectPr={onSelectRow}
      onOpenDialog={onOpenRowDialog}
    />
  ),
  play: async ({ canvasElement }) => {
    onSelectRow.mockClear();
    onOpenRowDialog.mockClear();
    await userEvent.click(
      await within(canvasElement).findByRole("button", {
        name: "Re-request review on reviewflow/reviewflow#434",
      }),
    );
    await expect(onOpenRowDialog).toHaveBeenCalledExactlyOnceWith(
      "requestReview",
      pushedSincePr,
      "changes-requested",
    );
    await expect(onSelectRow).not.toHaveBeenCalled();
  },
};

const onReviewRowChanges = fn();
const decidedPr: PrSummary = {
  ...buildPr(440, "Hold the lists still"),
  viewerReviewProgress: "decided",
  viewerCanDecline: true,
};

export const ReviewsAskedAgainStory: StoryObj<typeof PrBuckets> = {
  name: "PrBuckets Reviews asked again",
  render: () => (
    <BucketsFrame
      prsByBucket={loadedBuckets({
        ...initialFeed,
        "re-requested-reviews": [
          decidedPr,
          {
            ...buildPr(441, "Only started"),
            viewerReviewProgress: "started",
            viewerCanDecline: true,
          },
          {
            ...buildPr(442, "Asked through a team"),
            viewerReviewProgress: "decided",
          },
          {
            ...buildPr(443, "Started, through a team"),
            viewerReviewProgress: "started",
          },
        ],
      })}
      onSelectPr={onSelectRow}
      onReviewChanges={onReviewRowChanges}
      onOpenDialog={onOpenRowDialog}
    />
  ),
  play: async ({ canvasElement }) => {
    onSelectRow.mockClear();
    onReviewRowChanges.mockClear();
    onOpenRowDialog.mockClear();
    const canvas = within(canvasElement);
    await userEvent.click(
      await canvas.findByRole("button", {
        name: "Review changes on reviewflow/reviewflow#440",
      }),
    );
    await expect(onReviewRowChanges).toHaveBeenCalledExactlyOnceWith(
      decidedPr,
      "re-requested-reviews",
    );
    await userEvent.click(
      canvas.getByRole("button", {
        name: "Decline review on reviewflow/reviewflow#440",
      }),
    );
    await expect(onOpenRowDialog).toHaveBeenCalledExactlyOnceWith(
      "decline",
      decidedPr,
      "re-requested-reviews",
    );
    const namesOf = (number: number): (string | null)[] =>
      canvas
        .queryAllByRole("button", { name: new RegExp(`#${number}$`) })
        .map((button: HTMLElement) => button.getAttribute("aria-label"));
    await expect(namesOf(441)).toEqual([
      "Decline review on reviewflow/reviewflow#441",
    ]);
    await expect(namesOf(442)).toEqual([
      "Review changes on reviewflow/reviewflow#442",
    ]);
    await expect(namesOf(443)).toEqual([]);
    await expect(onSelectRow).not.toHaveBeenCalled();
  },
};

type Canvas = ReturnType<typeof within>;

/** A feed change is the server's, never a gesture: no pointer, no press. */
const pushFromServer = (canvas: Canvas, label: string): void => {
  canvas.getByRole("button", { name: label }).click();
};

/** Waits out the notice's fade-in. */
const expectNotice = async (canvas: Canvas, label: string): Promise<void> => {
  const notice = await canvas.findByRole("button", { name: label });
  await waitFor(async () => {
    await expect(notice).toBeVisible();
  });
};

const rowName = (number: number): RegExp =>
  new RegExp(`^Open reviewflow/reviewflow#${number} `);

const rowTops = (canvas: Canvas): number[] =>
  canvas
    .getAllByRole("listitem", { name: /^Open reviewflow\/reviewflow#/ })
    .map((row: HTMLElement) => Math.round(row.getBoundingClientRect().top));

export const HeldStory: StoryObj<typeof PrBuckets> = {
  name: "PrBuckets Held",
  render: () => <LiveBuckets />,
  play: async ({ canvasElement, step }) => {
    const canvas = within(canvasElement);

    await step("hovering a row holds the buckets", async () => {
      await userEvent.hover(
        await canvas.findByRole("listitem", { name: rowName(412) }),
      );
    });
    const topsAtFirst = rowTops(canvas);

    await step("a pull request changing bucket stays in place", async () => {
      pushFromServer(canvas, "Approve #420");
      await expectNotice(canvas, "2 updates");
      await expect(canvas.queryByText("Ready to merge")).toBeNull();
      await expect(
        canvas.getByRole("listitem", { name: rowName(420) }).closest("[inert]"),
      ).not.toBeNull();
    });

    await step("a new pull request is not shown", async () => {
      pushFromServer(canvas, "Request a review on #430");
      await expectNotice(canvas, "3 updates");
      await expect(
        canvas.queryByRole("listitem", { name: rowName(430) }),
      ).toBeNull();
    });

    await step("a closed pull request leaves a ghost", async () => {
      pushFromServer(canvas, "Close #415");
      await expectNotice(canvas, "4 updates");
      await expect(
        canvas.getByRole("listitem", { name: rowName(415) }).closest("[inert]"),
      ).not.toBeNull();
      await expect(rowTops(canvas)).toEqual(topsAtFirst);
    });

    await step("pressing the notice applies", async () => {
      await userEvent.click(canvas.getByRole("button", { name: "4 updates" }));
      await expect(await canvas.findByText("Ready to merge")).toBeVisible();
      await expect(
        await canvas.findByRole("listitem", { name: rowName(430) }),
      ).toBeVisible();
      await waitFor(async () => {
        await expect(
          canvas.queryByRole("listitem", { name: rowName(415) }),
        ).toBeNull();
        await expect(canvas.queryByText("Waiting for review")).toBeNull();
        await expect(
          canvas.getAllByRole("listitem", { name: rowName(420) }),
        ).toHaveLength(1);
      });
    });
  },
};
