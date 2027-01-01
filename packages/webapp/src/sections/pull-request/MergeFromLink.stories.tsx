import type { PullRequestsService } from "@reviewflow/modules";
import type { PullRequestDetailResponse } from "@reviewflow/sdk";
import type { Meta, StoryObj } from "@storybook/react-native";
import { ScreenScrollView } from "alouette";
import { ResourcesServerError } from "liwi-resources-client";
import type { ReactNode } from "react";
import { useState } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
// the ui package publishes no fixtures: its exports cannot name them
// eslint-disable-next-line import-x/no-relative-packages
import * as fixtures from "../../../../ui/src/stories/fixtures.ts";
import type { FakeServer } from "../prs/fakeServer.tsx";
import { FakeServerProvider, createFakeServer } from "../prs/fakeServer.tsx";
import { PullRequestView } from "./PullRequestView.tsx";
import { mergeConfirmationOf, pullRequestToMergeHref } from "./mergeAsked.ts";
import { forgetPullRequest } from "./pullRequestQueries.ts";

const pushedSha = "c0ffee7a4b3e8f60a1b2c3d4e5f60718293a4b5c";

const edit = fn<PullRequestsService["operations"]["edit"]>();
/** told of each change of the url's `merge` */
const setParams = fn();
const [orgLogin, repoName] = fixtures.ownerRepo.split("/") as [string, string];
/** where `/merge?prId=` redirects */
const redirectedTo = pullRequestToMergeHref({
  orgLogin,
  repoName,
  number: fixtures.number,
});
let detail: PullRequestDetailResponse = fixtures.detail;

const pushed: PullRequestDetailResponse = {
  ...fixtures.detail,
  pullRequest: { ...fixtures.detail.pullRequest, headSha: pushedSha },
};

const createServer = (): FakeServer =>
  createFakeServer(
    { id: 1, login: "grace", isAdmin: false },
    {
      pullRequests: {
        getReviewflowPr: () => Promise.resolve({ pr: null }),
        getPart: ({ part }) =>
          Promise.resolve(
            {
              detail,
              checks: fixtures.checks,
              timeline: fixtures.timeline,
              commits: fixtures.commits,
              files: fixtures.files,
            }[part],
          ),
        getCandidates: () => Promise.resolve(fixtures.candidates),
        getDiff: () =>
          Promise.resolve({
            ...fixtures.diff,
            source: "github",
            fallbackReason: null,
            sides: null,
          }),
        edit,
      },
    },
  );

/** The page as the link opens it, its url held in state. */
function OpenedFromLink(): ReactNode {
  const [url, setUrl] = useState<{ merge?: string }>(redirectedTo.params);
  return (
    <FakeServerProvider createServer={createServer}>
      <ScreenScrollView className="bg-screen">
        <PullRequestView
          ownerRepo={fixtures.ownerRepo}
          number={fixtures.number}
          tab="review"
          openCommit={null}
          mergeConfirmation={mergeConfirmationOf(url.merge, (next) => {
            setParams(next);
            setUrl((current) => ({ ...current, ...next }));
          })}
          headerStart={null}
          onTabChange={() => {}}
          onOpenCommitChange={() => {}}
        />
      </ScreenScrollView>
    </FakeServerProvider>
  );
}

const meta = {
  component: OpenedFromLink,
  parameters: {
    componentSubtitle: "The pull request's page opened to merge it",
  },
  beforeEach: () => {
    forgetPullRequest({
      ownerRepo: fixtures.ownerRepo,
      number: fixtures.number,
    });
    detail = fixtures.detail;
    edit.mockReset();
    setParams.mockClear();
  },
} satisfies Meta<typeof OpenedFromLink>;

export default meta;

type Story = StoryObj<typeof OpenedFromLink>;

const findBar = async (canvasElement: HTMLElement) =>
  within(
    await within(canvasElement).findByRole(
      "region",
      { name: "Merge this pull request" },
      { timeout: 10_000 },
    ),
  );

const pressMerge = async (canvasElement: HTMLElement): Promise<void> => {
  const bar = await findBar(canvasElement);
  await userEvent.click(
    await bar.findByRole("button", { name: "Merge" }, { timeout: 10_000 }),
  );
};

export const MergedStory: Story = {
  name: "Merge from a link, merged",
  play: async ({ canvasElement }) => {
    edit.mockResolvedValue({ edited: "merge", followUpError: null });
    const bar = await findBar(canvasElement);
    await bar.findByRole("button", { name: "Merge" }, { timeout: 10_000 });
    await expect(edit).not.toHaveBeenCalled();
    await pressMerge(canvasElement);
    await expect(await bar.findByText("Merged.")).toBeVisible();
    await expect(edit).toHaveBeenCalledWith(
      expect.objectContaining({
        edit: expect.objectContaining({
          kind: "merge",
          expectedHeadSha: fixtures.headSha,
        }),
      }),
    );
    // then the bar goes, and the url no longer asks
    await waitFor(
      () =>
        expect(setParams).toHaveBeenCalledExactlyOnceWith({ merge: undefined }),
      { timeout: 6000 },
    );
  },
};

export const RefusedByGitHubStory: Story = {
  name: "Merge from a link, refused by GitHub",
  play: async ({ canvasElement }) => {
    edit.mockRejectedValue(
      new ResourcesServerError("BAD_REQUEST", "Repository rule violations"),
    );
    await pressMerge(canvasElement);
    const bar = await findBar(canvasElement);
    await expect(
      await bar.findByText("Repository rule violations", { exact: false }),
    ).toBeVisible();
  },
};

export const HeadMovedStory: Story = {
  name: "Merge from a link, commits pushed while reading",
  play: async ({ canvasElement }) => {
    // GitHub refuses the head the diff showed, and the next read says why
    edit.mockImplementation(() => {
      detail = pushed;
      return Promise.reject(
        new ResourcesServerError("BAD_REQUEST", "Head branch was modified"),
      );
    });
    await pressMerge(canvasElement);
    const bar = await findBar(canvasElement);
    await expect(
      await bar.findByText("New commits were pushed since this was opened."),
    ).toBeVisible();
    await expect(bar.queryByRole("button", { name: "Merge" })).toBeNull();
    await userEvent.click(
      bar.getByRole("button", { name: "Show the latest changes" }),
    );
    await expect(
      await bar.findByRole("button", { name: "Merge" }),
    ).toBeVisible();
  },
};

export const DismissedStory: Story = {
  name: "Merge from a link, dismissed",
  play: async ({ canvasElement }) => {
    await expect(redirectedTo).toEqual({
      pathname: "/pr/[owner]/[repo]/[number]",
      params: {
        owner: orgLogin,
        repo: repoName,
        number: String(fixtures.number),
        tab: "review",
        merge: "1",
      },
    });
    await expect(mergeConfirmationOf(undefined, setParams)).toBeUndefined();
    const canvas = within(canvasElement);
    const bar = await findBar(canvasElement);
    await userEvent.click(bar.getByRole("button", { name: "Dismiss" }));
    await expect(
      canvas.queryByRole("region", { name: "Merge this pull request" }),
    ).toBeNull();
    await expect(setParams).toHaveBeenCalledExactlyOnceWith({
      merge: undefined,
    });
    // the page's own button is back
    await expect(
      await canvas.findByRole("button", { name: "Squash and merge" }),
    ).toBeVisible();
    await expect(edit).not.toHaveBeenCalled();
  },
};

export const InFlightStory: Story = {
  name: "Merge from a link, on its way",
  play: async ({ canvasElement }) => {
    edit.mockImplementation(() => new Promise(() => {}));
    await pressMerge(canvasElement);
    const bar = await findBar(canvasElement);
    await waitFor(() =>
      expect(bar.getByRole("button", { name: "Dismiss" })).toBeDisabled(),
    );
    await expect(setParams).not.toHaveBeenCalled();
  },
};

export const RetargetedStory: Story = {
  name: "Merge from a link, base branch changed while reading",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = await findBar(canvasElement);
    await bar.findByRole("button", { name: "Merge" }, { timeout: 10_000 });
    detail = {
      ...fixtures.detail,
      pullRequest: { ...fixtures.detail.pullRequest, baseRef: "release" },
    };
    await userEvent.click(
      canvas.getByRole("button", { name: "Read the pull request again" }),
    );
    await expect(
      await bar.findByText(
        "The base branch changed since this diff was shown.",
      ),
    ).toBeVisible();
    await expect(bar.queryByRole("button", { name: "Merge" })).toBeNull();
    await userEvent.click(
      bar.getByRole("button", { name: "Show the latest changes" }),
    );
    await expect(
      await bar.findByRole("button", { name: "Merge" }),
    ).toBeVisible();
    await expect(edit).not.toHaveBeenCalled();
  },
};
