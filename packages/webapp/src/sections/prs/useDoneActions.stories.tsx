import type {
  NotificationSummary,
  NotificationsFilter,
  PrBucket,
  PrSummary,
  PrsService,
  PullRequestsService,
  QueryMyNotificationsParams,
  QueryMyPrsParams,
} from "@reviewflow/modules";
import { createDoneActionsStore } from "@reviewflow/sdk";
import type { PullRequestDetail } from "@reviewflow/sdk";
import { DoneActionsContext, useRecordDoneAction } from "@reviewflow/ui";
import type { Meta, StoryObj } from "@storybook/react-native";
import { Button, ListHoldScope, ScreenScrollView } from "alouette";
import { ResourcesServerError } from "liwi-resources-client";
import type { ReactNode } from "react";
import { useState, useSyncExternalStore } from "react";
import { useResource } from "react-liwi";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";
import { NotificationsList } from "#/sections/notifications/NotificationsList.tsx";
import type { NotificationsResource } from "#/sections/notifications/NotificationsScreen.tsx";
import {
  buildNotification,
  loaded as loadedNotifications,
} from "#/sections/notifications/notificationFixtures.ts";
import { useReviewflowServices } from "#/services/ReviewflowServicesProvider.tsx";
import { useMyPrsByBucket } from "#/services/useMyPrsByBucket.ts";
// the ui package publishes no fixtures: its exports cannot name them
// eslint-disable-next-line import-x/no-relative-packages
import * as fixtures from "../../../../ui/src/stories/fixtures.ts";
import { PrBuckets } from "./PrBuckets.tsx";
import { FakeServerProvider, createFakeServer } from "./fakeServer.tsx";
import { buildPr, currentUser, loadedBuckets } from "./prBucketFixtures.ts";
import {
  useNotificationsWithDoneActions,
  usePrsWithDoneActions,
} from "./useDoneActions.ts";
import { useRowDialog } from "./useRowDialog.tsx";

type Feed = Partial<Record<PrBucket, PrSummary[]>>;

/** what the server lists, pushed by a story as its subscription would */
const createFeed = () => {
  const listeners = new Set<() => void>();
  let feed: Feed = {};
  let isOpened = true;
  const emit = (): void => {
    for (const listener of listeners) listener();
  };
  return {
    get: (): Feed => feed,
    push: (next: Feed): void => {
      feed = next;
      emit();
    },
    isOpened: (): boolean => isOpened,
    setOpened: (next: boolean): void => {
      isOpened = next;
      emit();
    },
    subscribe: (listener: () => void): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

const server = createFeed();

const edit = fn<PullRequestsService["operations"]["edit"]>();
const getPart = fn<PullRequestsService["operations"]["getPart"]>();
const declineReview = fn<PrsService["operations"]["declineReview"]>();

const queryMyPrs =
  fn<(params: QueryMyPrsParams) => { rows: PrSummary[]; total?: number }>();
const queryMyNotifications =
  fn<(params: QueryMyNotificationsParams) => { rows: NotificationSummary[] }>();

const number = fixtures.number;
const headSha = fixtures.headSha;

const createServer = () =>
  createFakeServer(
    { id: currentUser._id, login: currentUser.login, isAdmin: false },
    {
      prs: {
        getReviewDecline: () =>
          Promise.resolve({
            orgLogin: "reviewflow",
            repoName: "reviewflow",
            number,
            title: "Cache the cart totals per session",
            isClosed: false,
            state: "requested-by-name",
          }),
        declineReview,
      },
      pullRequests: {
        getReviewflowPr: () =>
          Promise.resolve({
            pr: { ...fixtures.reviewflowPr, requestedReviewers: [] },
          }),
        getPart,
        edit,
      },
    },
    {
      "prs.queryMyPrs": queryMyPrs,
      "notifications.queryMyNotifications": queryMyNotifications,
    },
  );

const boardScope = "every account";

function Board(): ReactNode {
  const prsByBucket = usePrsWithDoneActions(
    loadedBuckets(useSyncExternalStore(server.subscribe, server.get)),
    boardScope,
  );
  const recordDoneAction = useRecordDoneAction(boardScope);
  const { dialog, openDialog } = useRowDialog(recordDoneAction);

  return (
    <ScreenScrollView className="bg-screen" contentContainerClassName="p-l">
      <ListHoldScope>
        <PrBuckets
          prsByBucket={prsByBucket}
          pending={false}
          filters={{}}
          currentUser={currentUser}
          onSelectPr={fn()}
          onStartReview={fn(() => Promise.resolve())}
          onReviewChanges={fn()}
          onEnableAutoMerge={async (pr) => {
            await Promise.resolve();
            recordDoneAction(pr._id, { kind: "enableAutoMerge" });
          }}
          onOpenDialog={(action, pr) => {
            openDialog(action, pr, fn());
          }}
        />
      </ListHoldScope>
      {dialog}
    </ScreenScrollView>
  );
}

/** the page left for another one, and opened again */
function LeavableBoard(): ReactNode {
  const isOpened = useSyncExternalStore(server.subscribe, server.isOpened);
  return isOpened ? <Board /> : null;
}

interface ProvidersProps {
  lifetimeMs?: number;
  children: ReactNode;
}

function Providers({ lifetimeMs, children }: ProvidersProps): ReactNode {
  // oxlint-disable-next-line react/hook-use-state -- created once, never replaced
  const [store] = useState(() => createDoneActionsStore({ lifetimeMs }));
  return (
    <DoneActionsContext value={store}>
      <FakeServerProvider createServer={createServer}>
        {children}
      </FakeServerProvider>
    </DoneActionsContext>
  );
}

function BoardOfServer({
  lifetimeMs,
}: Pick<ProvidersProps, "lifetimeMs">): ReactNode {
  return (
    <Providers lifetimeMs={lifetimeMs}>
      <LeavableBoard />
    </Providers>
  );
}

const meta = {
  title: "sections/prs/useDoneActions",
  component: BoardOfServer,
  parameters: {
    componentSubtitle: "What was just done, shown before the server lists it",
  },
  beforeEach: () => {
    server.setOpened(true);
    edit.mockReset();
    edit.mockResolvedValue({ edited: "merge", followUpError: null });
    declineReview.mockReset();
    getPart.mockReset();
  },
} satisfies Meta<typeof BoardOfServer>;

export default meta;

type Story = StoryObj<typeof BoardOfServer>;

const mockDetail = (overrides: Partial<PullRequestDetail>): void => {
  getPart.mockResolvedValue({
    ...fixtures.detail,
    pullRequest: {
      ...fixtures.detail.pullRequest,
      reviewDecision: null,
      requestedReviewers: [],
      reviews: [],
      ...overrides,
    },
  });
};

const ada = { id: 21, login: "ada" };
const linus = { id: 22, login: "linus" };

const row: PrSummary = {
  ...buildPr(number, "Cache the cart totals per session", currentUser.login),
  headSha,
};
const requestedBy = (...logins: (typeof ada)[]): PrSummary => ({
  ...row,
  reviewState: "changesRequested",
  changesRequestedBy: logins,
  reviewersToAskAgain: [ada],
});
const ready: PrSummary = {
  ...row,
  reviewState: "approved",
  isReadyToMerge: true,
};
const otherPr = buildPr(510, "Drop the legacy slack token", currentUser.login);

const anotherAccountPr = buildPr(512, "Batch the team embeds");
const heldBackPr = {
  ...buildPr(511, "Try a second webhook queue", currentUser.login),
  isDraft: true,
};

const nameOf = (prNumber: number): RegExp =>
  new RegExp(`^Open reviewflow/reviewflow#${String(prNumber)} `);
// a ghost is inert, which hides its role: its title alone tells it is there
const expectGone = async (title = row.title): Promise<void> => {
  await waitFor(async () => {
    await expect(screen.queryByText(title)).toBeNull();
  });
};
const findRow = (prNumber: number): Promise<HTMLElement> =>
  screen.findByRole("listitem", { name: nameOf(prNumber) });
const expectShown = async (prNumber = number): Promise<void> => {
  await expect(await findRow(prNumber)).toBeInTheDocument();
};

/** The pointer back on a row once the press no longer lets the lists move. */
const holdBackAnUpdate = async (
  prNumber: number,
  feed: Feed,
): Promise<void> => {
  await userEvent.hover(await findRow(prNumber));
  await new Promise((resolve) => {
    setTimeout(resolve, 2700);
  });
  server.push({ ...feed, drafts: [heldBackPr] });
  await expect(
    await screen.findByText("1 update", undefined, { timeout: 2000 }),
  ).toBeInTheDocument();
  await expect(screen.queryByText(heldBackPr.title)).toBeNull();
};

type EditAnswer = Awaited<
  ReturnType<PullRequestsService["operations"]["edit"]>
>;

const pressRow = async (name: string): Promise<void> => {
  await userEvent.click(
    await screen.findByRole("button", {
      name: new RegExp(`^${name}.* reviewflow/reviewflow#${String(number)}$`),
    }),
  );
};

/** the dialog's, once it read the pull request */
const pressDialog = async (name: string): Promise<void> => {
  const button = await screen.findByRole("button", { name });
  await waitFor(async () => {
    await expect(button).toBeEnabled();
  });
  await userEvent.click(button);
};

const mockAskAgain = (): void => {
  mockDetail({
    reviews: [
      {
        author: "ada",
        state: "changesRequested",
        submittedAt: null,
        commitOid: fixtures.baseSha,
      },
      {
        author: "linus",
        state: "changesRequested",
        submittedAt: null,
        commitOid: headSha,
      },
    ],
  });
};

export const ReviewAskedAgainStory: Story = {
  name: "useDoneActions Review asked again from the only one requesting changes",
  beforeEach: () => {
    server.push({ "changes-requested": [requestedBy(ada), otherPr] });
    mockAskAgain();
  },
  play: async ({ step }) => {
    const answer = Promise.withResolvers<EditAnswer>();
    edit.mockReturnValue(answer.promise);

    await step("nothing changes before GitHub answered", async () => {
      await pressRow("Re-request review");
      await pressDialog("Re-request review");
      await expectShown();
    });

    await step("held again under the pointer, the list waits", async () => {
      await holdBackAnUpdate(510, {
        "changes-requested": [requestedBy(ada), otherPr],
      });
    });

    await step("then the row leaves, with what was held back", async () => {
      answer.resolve({ edited: "reviewers", followUpError: null });
      await expectGone();
      await expectShown(510);
      await expectShown(511);
    });

    await step("the server lists it elsewhere, without a flicker", async () => {
      server.push({
        "changes-requested": [otherPr],
        "waiting-for-review": [
          { ...row, reRequestedReviewers: [ada], reviewState: "requested" },
        ],
      });
      await userEvent.unhover(await findRow(510));
      await expectShown();
      await expect(await screen.findByText("Waiting for review")).toBeVisible();
    });

    await step("changes requested again show", async () => {
      server.push({ "changes-requested": [requestedBy(ada), otherPr] });
      await expect(
        await screen.findByRole("button", { name: /^Re-request review/ }),
      ).toBeInTheDocument();
    });
  },
};

export const SomeoneRemainsStory: Story = {
  name: "useDoneActions Review asked again, someone else still requesting changes",
  beforeEach: () => {
    server.push({ "changes-requested": [requestedBy(ada, linus)] });
    mockAskAgain();
  },
  play: async () => {
    await pressRow("Re-request review");
    await pressDialog("Re-request review");
    await waitFor(async () => {
      await expect(
        screen.queryByRole("button", { name: /^Re-request review/ }),
      ).toBeNull();
    });
    await expectShown();
  },
};

export const MergedStory: Story = {
  name: "useDoneActions Merged, with what the list held back",
  beforeEach: () => {
    server.push({ "ready-to-merge": [ready] });
    mockDetail({ mergeState: "clean" });
  },
  play: async () => {
    const answer = Promise.withResolvers<EditAnswer>();
    edit.mockReturnValue(answer.promise);
    await pressRow("Merge");
    await pressDialog("Merge");
    await holdBackAnUpdate(number, { "ready-to-merge": [ready] });
    answer.resolve({ edited: "merge", followUpError: null });
    await expectGone();
    await expectShown(511);
    await expect(screen.queryByText("Ready to merge")).toBeNull();
  },
};

export const BackOnAnotherVisitStory: Story = {
  name: "useDoneActions Confirmed, then back as before on another visit",
  beforeEach: () => {
    server.push({ "changes-requested": [requestedBy(ada)] });
    mockAskAgain();
  },
  play: async () => {
    await pressRow("Re-request review");
    await pressDialog("Re-request review");
    await expectGone();
    server.push({ "waiting-for-review": [row] });
    await expectShown();

    server.setOpened(false);
    await expectGone();
    // the request removed on the pull request's page
    server.push({ "changes-requested": [requestedBy(ada)] });
    server.setOpened(true);
    await expect(
      await screen.findByRole("button", { name: /^Re-request review/ }),
    ).toBeInTheDocument();
  },
};

export const ServerFasterStory: Story = {
  name: "useDoneActions The server faster than the answer",
  beforeEach: () => {
    server.push({ "changes-requested": [requestedBy(ada), otherPr] });
    mockAskAgain();
    edit.mockImplementation(async () => {
      server.push({ "changes-requested": [otherPr] });
      await new Promise((resolve) => {
        setTimeout(resolve, 50);
      });
      return { edited: "reviewers", followUpError: null };
    });
  },
  play: async () => {
    await pressRow("Re-request review");
    await pressDialog("Re-request review");
    await expectGone();
    await waitFor(async () => {
      await expect(screen.queryByRole("dialog")).toBeNull();
    });
    server.push({ "changes-requested": [requestedBy(ada), otherPr] });
    await expectShown();
  },
};

export const AutoMergeInDialogStory: Story = {
  name: "useDoneActions Auto-merge enabled from the merge dialog",
  beforeEach: () => {
    server.push({ "ready-to-merge": [ready] });
    mockDetail({ mergeState: "blocked", viewerCanEnableAutoMerge: true });
  },
  play: async () => {
    await pressRow("Merge");
    await pressDialog("Enable auto-merge");
    await waitFor(async () => {
      await expect(screen.queryByRole("button", { name: /^Merge/ })).toBeNull();
    });
    await expectShown();
  },
};

export const AutoMergeInRowStory: Story = {
  name: "useDoneActions Auto-merge enabled from the row",
  beforeEach: () => {
    server.push({
      "waiting-for-review": [{ ...row, canEnableAutoMerge: true }],
    });
  },
  play: async () => {
    await userEvent.click(
      await screen.findByRole("button", { name: /^Enable auto-merge/ }),
    );
    await waitFor(async () => {
      await expect(
        screen.queryByRole("button", { name: /^Enable auto-merge/ }),
      ).toBeNull();
    });
    await expectShown();
  },
};

const asked: PrSummary = {
  ...buildPr(number, row.title),
  viewerReviewProgress: "none",
  viewerCanDecline: true,
};

const decline = async (): Promise<void> => {
  await pressRow("Decline");
  await userEvent.type(
    await screen.findByRole("textbox", { name: /Reason/ }),
    "I am away this week",
  );
  await userEvent.click(screen.getByRole("button", { name: "Decline review" }));
};

const answerDecline = (state: "declined" | "reason-posted"): void => {
  declineReview.mockResolvedValue({ ...asked, isClosed: false, state });
};

export const DeclinedStory: Story = {
  name: "useDoneActions Declined",
  beforeEach: () => {
    server.push({ "requested-reviews": [asked] });
    answerDecline("declined");
  },
  play: async () => {
    await decline();
    await expectGone();
  },
};

export const ReasonPostedStory: Story = {
  name: "useDoneActions Reason posted, still requested",
  beforeEach: () => {
    server.push({ "requested-reviews": [asked] });
    answerDecline("reason-posted");
  },
  play: async () => {
    await decline();
    await screen.findByRole("button", { name: "Remove the request" });
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(async () => {
      await expect(screen.queryByRole("dialog")).toBeNull();
    });
    await expectShown();
  },
};

export const RefusedStory: Story = {
  name: "useDoneActions Refused by github",
  beforeEach: () => {
    server.push({ "ready-to-merge": [ready] });
    mockDetail({ mergeState: "clean" });
    edit.mockRejectedValue(
      new ResourcesServerError("BAD_REQUEST", "Base branch was modified."),
    );
  },
  play: async () => {
    await pressRow("Merge");
    await pressDialog("Merge");
    await screen.findByText("Base branch was modified.");
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(async () => {
      await expect(screen.queryByRole("dialog")).toBeNull();
    });
    await expectShown();
  },
};

export const NoNewsStory: Story = {
  name: "useDoneActions No news from the server",
  args: { lifetimeMs: 1500 },
  beforeEach: () => {
    server.push({ "ready-to-merge": [ready] });
    mockDetail({ mergeState: "clean" });
  },
  play: async () => {
    await pressRow("Merge");
    await pressDialog("Merge");
    await expectGone();
    await expect(
      await screen.findByRole(
        "listitem",
        { name: nameOf(number) },
        { timeout: 4000 },
      ),
    ).toBeInTheDocument();
  },
};

interface AccountProps {
  accountId: number | null;
}

/** the board as its route reads it */
function AccountBoard({ accountId }: AccountProps): ReactNode {
  const scope = String(accountId);
  const prsByBucket = usePrsWithDoneActions(
    useMyPrsByBucket({ accountId, skip: false }),
    scope,
  );
  const { dialog, openDialog } = useRowDialog(useRecordDoneAction(scope));

  return (
    <ScreenScrollView className="bg-screen" contentContainerClassName="p-l">
      <ListHoldScope>
        <PrBuckets
          prsByBucket={prsByBucket}
          pending={false}
          filters={{}}
          currentUser={currentUser}
          onSelectPr={fn()}
          onStartReview={fn(() => Promise.resolve())}
          onReviewChanges={fn()}
          onEnableAutoMerge={fn(() => Promise.resolve())}
          onOpenDialog={(action, pr) => {
            openDialog(action, pr, fn());
          }}
        />
      </ListHoldScope>
      {dialog}
    </ScreenScrollView>
  );
}

interface SwitchedAccountsProps {
  List: (props: AccountProps) => ReactNode;
}

function SwitchedAccounts({ List }: SwitchedAccountsProps): ReactNode {
  const [accountId, setAccountId] = useState<number | null>(null);
  return (
    <>
      <Button
        text="Every account"
        onPress={() => {
          setAccountId(null);
        }}
      />
      <Button
        text="Another account"
        onPress={() => {
          setAccountId(2);
        }}
      />
      <List accountId={accountId} />
    </>
  );
}

// rows that just came in ignore a press
const waitForSettledRows = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 600);
  });

const pressAccount = async (name: string): Promise<void> => {
  await userEvent.click(await screen.findByRole("button", { name }));
};

export const AccountChangedStory: Story = {
  name: "useDoneActions Another account shown before the server has it",
  render: () => (
    <Providers>
      <SwitchedAccounts List={AccountBoard} />
    </Providers>
  ),
  beforeEach: () => {
    mockDetail({ mergeState: "clean" });
    queryMyPrs.mockReset();
    queryMyPrs.mockImplementation(({ accountId, bucket }) => {
      if (bucket !== "ready-to-merge") return { rows: [] };
      return accountId === null
        ? { rows: [ready, otherPr], total: 4 }
        : { rows: [anotherAccountPr] };
    });
  },
  play: async ({ step }) => {
    await step("the row leaves the count with it", async () => {
      await expect(await screen.findByText("Showing 2 of 4")).toBeVisible();
      await waitForSettledRows();
      await pressRow("Merge");
      await pressDialog("Merge");
      await expectGone();
      await expect(await screen.findByText("Showing 1 of 3")).toBeVisible();
    });

    await step(
      "another account lists others, then it is still gone",
      async () => {
        await pressAccount("Another account");
        await expectShown(anotherAccountPr.number);
        await pressAccount("Every account");
        await expectShown(otherPr.number);
        await expect(screen.queryByText(row.title)).toBeNull();
      },
    );
  },
};

interface FeedOfNotificationsProps {
  filter: NotificationsFilter;
}

const notifications: NotificationSummary[] = [
  buildNotification(number, { prId: asked._id, title: row.title }),
];

interface DeclinableNotificationsProps {
  shown: NotificationsResource;
  scope: string;
}

function DeclinableNotifications({
  shown,
  scope,
}: DeclinableNotificationsProps): ReactNode {
  const { dialog, openDialog } = useRowDialog(useRecordDoneAction(scope));

  return (
    <ScreenScrollView className="bg-screen" contentContainerClassName="p-l">
      <ListHoldScope>
        <NotificationsList
          notifications={shown.data ?? []}
          emptyState={null}
          onOpen={fn()}
          onStartReview={fn(() => Promise.resolve())}
          onReviewChanges={fn()}
          onDecline={(notification, prId) => {
            openDialog(
              "decline",
              { ...notification, _id: prId, headSha: null },
              fn(),
            );
          }}
        />
      </ListHoldScope>
      {dialog}
    </ScreenScrollView>
  );
}

function FeedOfNotifications({ filter }: FeedOfNotificationsProps): ReactNode {
  const shown = useNotificationsWithDoneActions(
    loadedNotifications(notifications),
    filter,
    filter,
  );
  return <DeclinableNotifications shown={shown} scope={filter} />;
}

/** the notifications as their route reads them */
function AccountNotifications({ accountId }: AccountProps): ReactNode {
  const { notificationsService } = useReviewflowServices();
  const scope = String(accountId);
  const params: QueryMyNotificationsParams = {
    filter: "todo",
    accountId: accountId ?? undefined,
  };
  const shown = useNotificationsWithDoneActions(
    useResource(
      notificationsService.queries.queryMyNotifications,
      {
        params,
        subscribe: true,
      },
      [accountId],
    ),
    "todo",
    scope,
  );
  return <DeclinableNotifications shown={shown} scope={scope} />;
}

export const NotificationDeclinedStory: Story = {
  name: "useDoneActions Declined, among the notifications to do",
  render: () => (
    <Providers>
      <FeedOfNotifications filter="todo" />
    </Providers>
  ),
  beforeEach: () => {
    answerDecline("declined");
  },
  play: async () => {
    await decline();
    await expectGone();
  },
};

export const NotificationDoneStory: Story = {
  name: "useDoneActions Declined, among every notification",
  render: () => (
    <Providers>
      <FeedOfNotifications filter="all" />
    </Providers>
  ),
  beforeEach: () => {
    answerDecline("declined");
  },
  play: async () => {
    await decline();
    await expect(
      await screen.findByText("No longer requested"),
    ).toBeInTheDocument();
    await expect(screen.queryByRole("button", { name: /^Decline/ })).toBeNull();
    await expectShown();
  },
};

export const NotificationAccountChangedStory: Story = {
  name: "useDoneActions Declined, then the notifications of another account",
  render: () => (
    <Providers>
      <SwitchedAccounts List={AccountNotifications} />
    </Providers>
  ),
  beforeEach: () => {
    answerDecline("declined");
    queryMyNotifications.mockReset();
    queryMyNotifications.mockImplementation(({ accountId }) => ({
      rows:
        accountId === undefined
          ? [...notifications, buildNotification(otherPr.number)]
          : [buildNotification(anotherAccountPr.number)],
    }));
  },
  play: async () => {
    await expectShown();
    await waitForSettledRows();
    await decline();
    await expectGone();
    await pressAccount("Another account");
    await expectShown(anotherAccountPr.number);
    await pressAccount("Every account");
    await expectShown(otherPr.number);
    await expect(screen.queryByText(row.title)).toBeNull();
  },
};
