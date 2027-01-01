import type {
  PrRowDialogAction,
  PrSummary,
  PrsService,
  PullRequestsService,
} from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { Button, View } from "alouette";
import { ResourcesServerError } from "liwi-resources-client";
import type { ReactNode } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { queryClient } from "#/sections/pull-request/pullRequestQueries.ts";
// the ui package publishes no fixtures: its exports cannot name them
// eslint-disable-next-line import-x/no-relative-packages
import * as fixtures from "../../../../ui/src/stories/fixtures.ts";
import type { FakeServer } from "./fakeServer.tsx";
import { FakeServerProvider, createFakeServer } from "./fakeServer.tsx";
import { buildPr } from "./prBucketFixtures.ts";
import { useRowDialog } from "./useRowDialog.tsx";

const row: PrSummary = {
  ...buildPr(fixtures.number, "Cache the cart totals per session"),
  headSha: fixtures.headSha,
};

const readDetail = fn(() => Promise.resolve(fixtures.detail));
const getReviewDecline = fn<PrsService["operations"]["getReviewDecline"]>();
const declineReview = fn<PrsService["operations"]["declineReview"]>();
const edit = fn<PullRequestsService["operations"]["edit"]>();
let server: FakeServer;

const createServer = (): FakeServer => {
  server = createFakeServer(
    { id: 1, login: "chris", isAdmin: false },
    {
      prs: {
        getReviewDecline,
        declineReview,
      },
      pullRequests: {
        getReviewflowPr: () =>
          Promise.resolve({
            pr: { ...fixtures.reviewflowPr, requestedReviewers: [] },
          }),
        getPart: readDetail,
        edit,
      },
    },
  );
  return server;
};

interface ListProps {
  action: PrRowDialogAction;
  pr: PrSummary;
}

function List({ action, pr }: ListProps): ReactNode {
  const { dialog, openDialog } = useRowDialog(fn());
  return (
    <View className="items-start p-l">
      <Button
        text="Open"
        onPress={() => {
          openDialog(action, pr, fn());
        }}
      />
      {dialog}
    </View>
  );
}

const meta = {
  title: "sections/prs/useRowDialog",
  component: List,
  parameters: {
    componentSubtitle: "A row's action, from the list to a fake server",
  },
  args: { action: "merge", pr: row },
  render: (args) => (
    <FakeServerProvider createServer={createServer}>
      <List {...args} />
    </FakeServerProvider>
  ),
  beforeEach: () => {
    readDetail.mockReset();
    readDetail.mockResolvedValue(fixtures.detail);
    edit.mockReset();
    declineReview.mockReset();
    getReviewDecline.mockReset();
    getReviewDecline.mockResolvedValue({
      ...row,
      isClosed: false,
      state: "requested-by-name",
    });
  },
} satisfies Meta<typeof List>;

export default meta;

type Story = StoryObj<typeof List>;

const openDialog = async (): Promise<void> => {
  await userEvent.click(await screen.findByRole("button", { name: "Open" }));
};

const reconnect = async (): Promise<void> => {
  for (const state of ["reconnect-scheduled", "connected"] as const) {
    server.setConnectionState(state);
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
  }
};

export const PushedSinceTheRowStory: Story = {
  name: "useRowDialog Commits pushed since the row was shown",
  args: { pr: { ...row, headSha: fixtures.baseSha } },
  play: async () => {
    await openDialog();
    await expect(
      await screen.findByText("New commits were pushed since this was opened."),
    ).toBeVisible();
    await expect(screen.queryByRole("button", { name: "Merge" })).toBeNull();
  },
};

export const RefusedThenUnreadableStory: Story = {
  name: "useRowDialog Refused, then the pull request cannot be read",
  play: async () => {
    edit.mockRejectedValue(
      new ResourcesServerError("BAD_REQUEST", "Base branch was modified."),
    );
    await openDialog();
    const merge = await screen.findByRole("button", { name: "Merge" });
    await waitFor(async () => {
      await expect(merge).toBeEnabled();
    });
    readDetail.mockRejectedValue(
      new ResourcesServerError("BAD_REQUEST", "GitHub is unavailable"),
    );
    await userEvent.click(merge);
    await expect(
      await screen.findByText("Base branch was modified."),
    ).toBeVisible();
    await expect(readDetail).toHaveBeenCalledTimes(2);
    await expect(screen.queryByText("GitHub is unavailable")).toBeNull();
  },
};

export const ReviewRequestStory: Story = {
  name: "useRowDialog Review asked again, but not on the current head",
  args: { action: "requestReview" },
  play: async () => {
    const changesRequested = (author: string, commitOid: string) => ({
      author,
      state: "changesRequested" as const,
      submittedAt: null,
      commitOid,
    });
    readDetail.mockResolvedValue({
      ...fixtures.detail,
      pullRequest: {
        ...fixtures.detail.pullRequest,
        requestedReviewers: [],
        reviews: [
          changesRequested("linus", fixtures.baseSha),
          changesRequested("ada", fixtures.headSha),
        ],
      },
    });
    edit.mockResolvedValue({ edited: "reviewers", followUpError: null });
    await openDialog();
    await screen.findByText("A new review will be requested from @linus.");
    await expect(edit).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: "Re-request review" }),
    );
    await expect(edit).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        edit: expect.objectContaining({ kind: "reviewers", add: ["linus"] }),
      }),
    );
    await waitFor(async () => {
      await expect(screen.queryByRole("dialog")).toBeNull();
    });
  },
};

export const DeclinedInTwoStepsStory: Story = {
  name: "useRowDialog Declined, its request removed on the second press",
  args: { action: "decline" },
  play: async () => {
    const declined = { ...row, isClosed: false };
    declineReview
      .mockResolvedValueOnce({ ...declined, state: "reason-posted" })
      .mockResolvedValueOnce({ ...declined, state: "declined" });
    await openDialog();
    await userEvent.type(
      await screen.findByRole("textbox", { name: /Reason/ }),
      "I am away this week",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Decline review" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Remove the request" }),
    );
    await expect(declineReview.mock.calls).toEqual([
      [{ prId: row._id, reason: "I am away this week" }],
      [{ prId: row._id, reason: null }],
    ]);
    await waitFor(async () => {
      await expect(screen.queryByRole("dialog")).toBeNull();
    });
    await expect(readDetail).not.toHaveBeenCalled();

    await expect(getReviewDecline).toHaveBeenCalledOnce();
    await reconnect();
    await expect(getReviewDecline).toHaveBeenCalledOnce();
  },
};

export const ReopenedStory: Story = {
  name: "useRowDialog Reopened",
  play: async ({ step }) => {
    await openDialog();
    await screen.findByText("Commit message");
    await expect(readDetail).toHaveBeenCalledOnce();

    await step(
      "closed, it reads nothing when the connection is back",
      async () => {
        await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
        await waitFor(async () => {
          await expect(screen.queryByRole("dialog")).toBeNull();
        });
        await queryClient.invalidateQueries({ refetchType: "none" });
        await reconnect();
        await expect(readDetail).toHaveBeenCalledOnce();
      },
    );

    await step("opened again, it reads the pull request anew", async () => {
      await openDialog();
      await screen.findByText("Commit message");
      await expect(readDetail).toHaveBeenCalledTimes(2);
    });
  },
};
