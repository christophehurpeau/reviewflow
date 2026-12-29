import type {
  DiffImpactsResponse,
  DiffWalkthrough,
  PullRequestDiffResponse,
} from "@reviewflow/sdk";
import type { Meta, StoryObj } from "@storybook/react-native";
import { ScreenScrollView } from "alouette";
import type { ReactNode } from "react";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { PullRequestImpactsState } from "../dataSource.ts";
import { PullRequestReviewDraftProvider } from "../services/PullRequestReviewDraftProvider.tsx";
import { Story } from "../stories/Story.tsx";
import * as fixtures from "../stories/fixtures.ts";
import { MockDataSourceProvider } from "../stories/mockDataSource.tsx";
import { DiffSettingsProvider } from "./branch-diff/use-diff-settings.tsx";
import { DiffRefused, PullRequestDiffView } from "./pull-request-diff-view.tsx";

const meta = {
  component: PullRequestDiffView,
  parameters: {
    componentSubtitle:
      "One range of the pull request's diff, with its toolbar, in @pierre/diffs",
  },
} satisfies Meta<typeof PullRequestDiffView>;

export default meta;

export const PreviewStory: StoryObj<typeof PullRequestDiffView> = {
  name: "PullRequestDiffView Preview",
  render: () => (
    <MockDataSourceProvider>
      <DiffSettingsProvider>
        <PullRequestReviewDraftProvider
          latest={{ head: fixtures.headSha, base: fixtures.baseSha }}
        >
          <ScreenScrollView
            className="bg-screen"
            contentContainerClassName="p-l"
          >
            <PullRequestDiffView
              range={{
                ...fixtures.ref,
                head: fixtures.headSha,
                base: fixtures.baseSha,
              }}
            />
          </ScreenScrollView>
        </PullRequestReviewDraftProvider>
      </DiffSettingsProvider>
    </MockDataSourceProvider>
  ),
};

export const ReadingOrderStory: StoryObj<typeof PullRequestDiffView> = {
  name: "PullRequestDiffView Reading order",
  render: () => (
    <MockDataSourceProvider diff={{ value: fixtures.readingOrderDiff }}>
      <DiffSettingsProvider fileOrder="reading">
        <PullRequestReviewDraftProvider
          latest={{ head: fixtures.headSha, base: fixtures.baseSha }}
        >
          <ScreenScrollView
            className="bg-screen"
            contentContainerClassName="p-l"
          >
            <PullRequestDiffView
              range={{
                ...fixtures.ref,
                head: fixtures.headSha,
                base: fixtures.baseSha,
              }}
            />
          </ScreenScrollView>
        </PullRequestReviewDraftProvider>
      </DiffSettingsProvider>
    </MockDataSourceProvider>
  ),
};

interface ImpactsStoryProps {
  impacts?: Partial<PullRequestImpactsState>;
}

function ImpactsView({ impacts }: ImpactsStoryProps): ReactNode {
  return (
    <MockDataSourceProvider
      diff={{ value: fixtures.readingOrderDiff }}
      impacts={impacts}
    >
      <DiffSettingsProvider fileOrder="reading">
        <PullRequestReviewDraftProvider
          latest={{ head: fixtures.headSha, base: fixtures.baseSha }}
        >
          <ScreenScrollView
            className="bg-screen"
            contentContainerClassName="p-l"
          >
            <PullRequestDiffView
              range={{
                ...fixtures.ref,
                head: fixtures.headSha,
                base: fixtures.baseSha,
              }}
            />
          </ScreenScrollView>
        </PullRequestReviewDraftProvider>
      </DiffSettingsProvider>
    </MockDataSourceProvider>
  );
}

export const ImpactsStory: StoryObj<typeof PullRequestDiffView> = {
  name: "PullRequestDiffView Impacts",
  render: () => <ImpactsView />,
};

export const ImpactsReadingStory: StoryObj<typeof PullRequestDiffView> = {
  name: "PullRequestDiffView Impacts reading",
  render: () => <ImpactsView impacts={{ value: null, reading: true }} />,
};

export const ImpactsFailedStory: StoryObj<typeof PullRequestDiffView> = {
  name: "PullRequestDiffView Impacts failed",
  render: () => (
    <ImpactsView impacts={{ value: null, error: "git diff failed" }} />
  ),
};

export const ImpactsTooLargeStory: StoryObj<typeof PullRequestDiffView> = {
  name: "PullRequestDiffView Impacts too large",
  render: () => (
    <ImpactsView impacts={{ value: { tooLarge: true, reason: "files" } }} />
  ),
};

const widelyUsed: DiffImpactsResponse = {
  tooLarge: false,
  files: [
    {
      path: "packages/sdk/src/cart/totals.ts",
      exports: [
        {
          name: "totalsOf",
          removed: false,
          importers: Array.from({ length: 60 }, (_, index) => ({
            path: `packages/ui/src/screen-${String(index)}.tsx`,
            test: index % 4 === 0,
          })),
        },
      ],
    },
  ],
  notAnalyzed: [],
  unresolvedIn: [],
};

export const ImpactsWidelyUsedStory: StoryObj<typeof PullRequestDiffView> = {
  name: "PullRequestDiffView Impacts past 50 files",
  render: () => <ImpactsView impacts={{ value: widelyUsed }} />,
};

export const RefusedStory: StoryObj<typeof PullRequestDiffView> = {
  name: "PullRequestDiffView Refusal",
  render: () => (
    <Story>
      <Story.Section title="not configured">
        <DiffRefused
          refused={{
            reason: "notConfigured",
            ownerRepo: fixtures.ownerRepo,
            configPath: "/Users/ada/.reviewflow-app/config.json",
            detail: "christophehurpeau/storefront is not in the config file.",
          }}
        />
      </Story.Section>
      <Story.Section title="invalid path">
        <DiffRefused
          refused={{
            reason: "invalidPath",
            ownerRepo: fixtures.ownerRepo,
            configPath: "/Users/ada/.reviewflow-app/config.json",
            detail: "The path does not exist.",
          }}
        />
      </Story.Section>
    </Story>
  ),
};

const splitFile = "src/cart/totals.ts";

const splitFileDiff: PullRequestDiffResponse = {
  ...fixtures.diff,
  omitted: [],
  groups: [{ name: "", paths: [splitFile] }],
  patch: `diff --git a/${splitFile} b/${splitFile}
index 1111111..2222222 100644
--- a/${splitFile}
+++ b/${splitFile}
@@ -1,2 +1,3 @@
 import { computeTotals } from "./compute.ts";
+import { cache } from "./cache.ts";
 
@@ -40,2 +41,2 @@
-export const itemCount = (cart: Cart) => cart.items.length;
+export const itemCount = (cart: Cart) => cart.lines.length;
 
`,
};

const splitFileWalkthrough: DiffWalkthrough = {
  version: 2,
  head: fixtures.headSha,
  base: fixtures.baseSha,
  writtenAt: "2026-11-01T00:00:00Z",
  title: "Cache the cart's totals",
  ticket: null,
  problem: {
    text: "The totals are computed at each render.",
    sources: [{ label: "Description", url: null }],
  },
  weaknesses: [],
  chapters: [
    {
      id: "cart",
      title: "The cart",
      summary: "The cache, then the count it relies on.",
      steps: [
        {
          id: "cache",
          title: "Read the cache",
          explanation: "The totals come from the cache.",
          hunks: [`${splitFile}#1`],
          notes: [],
          concerns: [],
        },
        {
          id: "count",
          title: "Count the lines",
          explanation: "A cart counts its lines.",
          hunks: [`${splitFile}#2`],
          notes: [],
          concerns: [],
        },
      ],
    },
  ],
  hunks: {
    [`${splitFile}#1`]: {
      path: splitFile,
      oldStart: 1,
      oldLines: 2,
      newStart: 1,
      newLines: 3,
    },
    [`${splitFile}#2`]: {
      path: splitFile,
      oldStart: 40,
      oldLines: 2,
      newStart: 41,
      newLines: 2,
    },
  },
};

const onFileViewed = fn();

/** GitHub's marks held in the story, which every edit reaches at once. */
function SplitFileView(): ReactNode {
  const [viewed, setViewed] = useState(false);
  return (
    <MockDataSourceProvider diff={{ value: splitFileDiff }}>
      <DiffSettingsProvider>
        <PullRequestReviewDraftProvider
          latest={{ head: fixtures.headSha, base: fixtures.baseSha }}
        >
          <ScreenScrollView
            className="bg-screen"
            contentContainerClassName="p-l"
          >
            <PullRequestDiffView
              range={{
                ...fixtures.ref,
                head: fixtures.headSha,
                base: fixtures.baseSha,
              }}
              walkthrough={{
                walkthrough: splitFileWalkthrough,
                layout: "stacked",
              }}
              review={{
                headSha: fixtures.headSha,
                threads: [],
                files: [
                  {
                    path: splitFile,
                    additions: 2,
                    deletions: 1,
                    change: "modified",
                    viewed: viewed ? "viewed" : "unviewed",
                  },
                ],
                commentable: true,
                rightOnly: false,
                editing: {
                  pullRequest: fixtures.detail.pullRequest,
                  onEdited: () => Promise.resolve(),
                },
                onViewed: (path, next) => {
                  onFileViewed(path, next);
                  setViewed(next);
                  return Promise.resolve();
                },
              }}
            />
          </ScreenScrollView>
        </PullRequestReviewDraftProvider>
      </DiffSettingsProvider>
    </MockDataSourceProvider>
  );
}

export const WalkthroughSplitFileStory: StoryObj<typeof PullRequestDiffView> = {
  name: "PullRequestDiffView Walkthrough, a file split between two steps",
  render: () => <SplitFileView />,
  play: async ({ canvasElement, step }) => {
    onFileViewed.mockClear();
    const canvas = within(canvasElement);
    const boxes = (name: string): HTMLElement[] =>
      canvas.getAllByRole("checkbox", { name });
    const expectChecked = async (
      name: string,
      expected: boolean[],
    ): Promise<void> => {
      await waitFor(async () => {
        await expect(
          boxes(name).map((box) => box.getAttribute("aria-checked") === "true"),
        ).toEqual(expected);
      });
    };
    // the viewer is loaded lazily
    await waitFor(
      async () => {
        await expect(boxes("Viewed")).toHaveLength(2);
      },
      { timeout: 10_000 },
    );

    await step("a part marked leaves the other one to read", async () => {
      await userEvent.click(boxes("Viewed")[0]!);
      await expectChecked("Viewed", [true, false]);
      await expectChecked("Read", [true, false]);
      await expect(canvas.getAllByText("1 / 2 parts viewed")).toHaveLength(2);
      await expect(
        canvas.getAllByRole("button", { name: `Close ${splitFile}` }),
      ).toHaveLength(1);
      await expect(onFileViewed).not.toHaveBeenCalled();
    });

    await step("the last part marks the file on GitHub", async () => {
      await userEvent.click(boxes("Viewed")[1]!);
      await expectChecked("Viewed", [true, true]);
      await expectChecked("Read", [true, true]);
      await expect(onFileViewed.mock.calls).toEqual([[splitFile, true]]);
    });

    await step("a part taken off keeps the other one viewed", async () => {
      await userEvent.click(boxes("Viewed")[0]!);
      await expectChecked("Viewed", [false, true]);
      await expect(onFileViewed).toHaveBeenLastCalledWith(splitFile, false);
    });
  },
};
