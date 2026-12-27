import type { PullRequestsService } from "@reviewflow/modules";
import { PullRequestListNavigation, useListNavigation } from "@reviewflow/ui";
import type { PullRequestTab } from "@reviewflow/ui";
import type { Meta, StoryObj } from "@storybook/react-native";
import { ScreenScrollView } from "alouette";
import { ResourcesServerError } from "liwi-resources-client";
import type { ReactNode } from "react";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
// the ui package publishes no fixtures: its exports cannot name them
// eslint-disable-next-line import-x/no-relative-packages
import * as fixtures from "../../../../ui/src/stories/fixtures.ts";
import { PullRequestDetailScreen } from "./PullRequestView.tsx";
import { createQueryClient } from "./pullRequestQueries.ts";

type Operations = PullRequestsService["operations"];

const parts = {
  detail: fixtures.detail,
  checks: fixtures.checks,
  timeline: fixtures.timeline,
  commits: fixtures.commits,
  files: fixtures.files,
};

const createOperations = (overrides: Partial<Operations> = {}): Operations => ({
  getReviewflowPr: () => Promise.resolve({ pr: null }),
  getPart: ({ part }) => Promise.resolve(parts[part]),
  getCandidates: () => Promise.resolve(fixtures.candidates),
  getRevisions: () => Promise.resolve({ revisions: [], revisionsTotal: 0 }),
  getDiff: () =>
    Promise.resolve({
      ...fixtures.diff,
      source: "github",
      fallbackReason: null,
      sides: null,
    }),
  edit: ({ edit }) =>
    Promise.resolve({ edited: edit.kind, followUpError: null }),
  ...overrides,
});

const never = (): Promise<never> => new Promise(() => {});

const useAlwaysReady = (): boolean => true;

interface ScreenCaseProps {
  operations?: Partial<Operations>;
  initialTab?: PullRequestTab;
}

function ScreenCase({
  operations,
  initialTab = "timeline",
}: ScreenCaseProps): ReactNode {
  const [tab, setTab] = useState<PullRequestTab>(initialTab);
  // oxlint-disable-next-line react/hook-use-state -- created once, never replaced
  const [client] = useState(createQueryClient);
  // oxlint-disable-next-line react/hook-use-state -- created once, never replaced
  const [allOperations] = useState(() => createOperations(operations));
  return (
    <ScreenScrollView className="bg-screen">
      <PullRequestDetailScreen
        client={client}
        operations={allOperations}
        userLogin="ada"
        useIsReady={useAlwaysReady}
        ownerRepo={fixtures.ownerRepo}
        number={fixtures.number}
        tab={tab}
        openCommit={null}
        headerStart={null}
        onTabChange={setTab}
        onOpenCommitChange={() => {}}
      />
    </ScreenScrollView>
  );
}

const meta = {
  component: PullRequestDetailScreen,
  parameters: {
    componentSubtitle:
      "A pull request read and edited on GitHub as the signed-in user",
  },
} satisfies Meta<typeof PullRequestDetailScreen>;

export default meta;

type Story = StoryObj<typeof PullRequestDetailScreen>;

export const ConversationStory: Story = {
  name: "PullRequestDetailScreen Conversation",
  render: () => <ScreenCase />,
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole("button", { name: "Comment" }),
    ).toBeVisible();
  },
};

export const ReviewStory: Story = {
  name: "PullRequestDetailScreen Review",
  render: () => <ScreenCase initialTab="review" />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      await canvas.findByRole("button", { name: "Read commit by commit" }),
    ).toHaveAttribute("aria-disabled", "true");
    await expect(canvas.queryByText(/local git/)).toBeNull();
  },
};

export const LoadingStory: Story = {
  name: "PullRequestDetailScreen Loading",
  render: () => <ScreenCase operations={{ getPart: never }} />,
};

const getPartWithoutChecks = fn<Operations["getPart"]>(({ part }) =>
  Promise.resolve(parts[part]),
);

/** GitHub is not asked for the checks reviewflow holds for the same head. */
export const ReviewflowChecksStory: Story = {
  name: "PullRequestDetailScreen Checks held by reviewflow",
  render: () => (
    <ScreenCase
      initialTab="checks"
      operations={{
        getPart: getPartWithoutChecks,
        getReviewflowPr: () =>
          Promise.resolve({
            pr: { ...fixtures.reviewflowPr, headSha: fixtures.headSha },
          }),
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(/read from GitHub at/);
    const asked = getPartWithoutChecks.mock.calls.map(([{ part }]) => part);
    await expect(asked).toContain("detail");
    await expect(asked).not.toContain("checks");
  },
};

export const DiffTooLargeStory: Story = {
  name: "PullRequestDetailScreen Diff GitHub refuses",
  render: () => (
    <ScreenCase
      initialTab="review"
      operations={{
        getDiff: () =>
          Promise.reject(
            new ResourcesServerError(
              "BAD_REQUEST",
              "GitHub does not serve a diff of more than 300 files or 20,000 lines. Open the pull request on GitHub to read it",
            ),
          ),
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByText(/more than 300 files/),
    ).toBeVisible();
  },
};

const failingWith = (code: string, message: string): Partial<Operations> => ({
  getPart: () => Promise.reject(new ResourcesServerError(code, message)),
});

export const NoAccessStory: Story = {
  name: "PullRequestDetailScreen No access",
  render: () => (
    <ScreenCase
      operations={failingWith(
        "NOT_FOUND",
        "Reviewflow follows no such repository in your accounts",
      )}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(/no such repository/)).toBeVisible();
    // the way out: GitHub may show what reviewflow cannot
    await expect(
      canvas.getByRole("link", { name: "Open on GitHub" }),
    ).toHaveAttribute(
      "href",
      `https://github.com/${fixtures.ownerRepo}/pull/${String(fixtures.number)}`,
    );
  },
};

export const RateLimitedStory: Story = {
  name: "PullRequestDetailScreen Rate limited",
  render: () => (
    <ScreenCase
      operations={failingWith(
        "TOO_MANY_REQUESTS",
        "You reached the GitHub rate limit of your account, shared with your other tools. Try again in 12 minutes",
      )}
    />
  ),
};

const getPartAfterLoss = fn<Operations["getPart"]>(({ part }) =>
  Promise.resolve(parts[part]),
);

/** The server may have posted the comment: it is read again, and not called a failure. */
export const AnswerLostStory: Story = {
  name: "PullRequestDetailScreen Connection lost during an edit",
  render: () => (
    <ScreenCase
      operations={{
        getPart: getPartAfterLoss,
        edit: () =>
          Promise.reject(
            new Error("Failed to get ack, connection state is now closed"),
          ),
      }}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const [comment] = await canvas.findAllByRole("textbox", {
      name: "New comment",
    });
    await userEvent.click(comment!);
    await userEvent.keyboard("Looks good");
    const reads = getPartAfterLoss.mock.calls.length;
    await userEvent.click(canvas.getByRole("button", { name: "Comment" }));
    const message = await canvas.findByText(/this may have been done/);
    // it fades in
    await waitFor(() => expect(message).toBeVisible());
    await waitFor(() =>
      expect(getPartAfterLoss.mock.calls.length).toBeGreaterThan(reads),
    );
  },
};

const openedList = [fixtures.number, fixtures.number + 1].map((number) => ({
  ownerRepo: fixtures.ownerRepo,
  number,
}));

function ListCase(): ReactNode {
  const [current, setCurrent] = useState(openedList[0]!);
  // oxlint-disable-next-line react/hook-use-state -- created once, never replaced
  const [client] = useState(createQueryClient);
  // oxlint-disable-next-line react/hook-use-state -- created once, never replaced
  const [operations] = useState(createOperations);
  const navigation = useListNavigation(
    "requested-reviews",
    openedList,
    current,
  );
  return (
    <ScreenScrollView className="bg-screen">
      <PullRequestDetailScreen
        key={current.number}
        client={client}
        operations={operations}
        userLogin="ada"
        useIsReady={useAlwaysReady}
        ownerRepo={current.ownerRepo}
        number={current.number}
        tab="timeline"
        openCommit={null}
        headerStart={null}
        headerEnd={
          navigation === null ? null : (
            <PullRequestListNavigation
              navigation={navigation}
              onNavigate={setCurrent}
            />
          )
        }
        onTabChange={() => {}}
        onOpenCommitChange={() => {}}
      />
    </ScreenScrollView>
  );
}

/** The next pull request opens at its top, whatever was read of this one. */
export const OpenedFromListStory: Story = {
  name: "PullRequestDetailScreen Opened from a list",
  render: () => <ListCase />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const comment = await canvas.findByRole("button", { name: "Comment" });
    comment.scrollIntoView();
    const position = canvas.getAllByText("1 / 2")[0]!;
    await expect(position.getBoundingClientRect().top).toBeLessThan(0);

    const [next] = canvas.getAllByRole("button", {
      name: /^Next pull request/,
    });
    // not `userEvent`, which scrolls to what it presses
    next!.click();
    const nextPosition = await canvas.findByText("2 / 2");
    await expect(
      nextPosition.getBoundingClientRect().top,
    ).toBeGreaterThanOrEqual(0);
  },
};
