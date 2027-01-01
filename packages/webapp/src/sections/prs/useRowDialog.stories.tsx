import type {
  PrRowDialogAction,
  PrSummary,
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
const edit = fn<PullRequestsService["operations"]["edit"]>();
let server: FakeServer;

const createServer = (): FakeServer => {
  server = createFakeServer(
    { id: 1, login: "chris", isAdmin: false },
    {
      getReviewflowPr: () =>
        Promise.resolve({
          pr: { ...fixtures.reviewflowPr, requestedReviewers: [] },
        }),
      getPart: readDetail,
      edit,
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
          openDialog(action, pr, "ready-to-merge");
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
  },
} satisfies Meta<typeof List>;

export default meta;

type Story = StoryObj<typeof List>;

const openDialog = async (): Promise<void> => {
  await userEvent.click(await screen.findByRole("button", { name: "Open" }));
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
        server.setConnectionState("reconnect-scheduled");
        await new Promise((resolve) => {
          setTimeout(resolve, 50);
        });
        server.setConnectionState("connected");
        await new Promise((resolve) => {
          setTimeout(resolve, 50);
        });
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
