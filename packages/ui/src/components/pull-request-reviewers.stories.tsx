import type {
  PullRequestCandidatesResponse,
  PullRequestDetail,
} from "@reviewflow/sdk";
import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "alouette";
import type { ReactElement } from "react";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { Story } from "../stories/Story.tsx";
import * as fixtures from "../stories/fixtures.ts";
import { portrait } from "../stories/portrait.ts";
import { Reviewers } from "./pull-request-reviewers.tsx";

const candidates: PullRequestCandidatesResponse = {
  ...fixtures.candidates,
  suggestedReviewers: [
    {
      login: "ghopper",
      name: "Grace Hopper",
      avatarUrl: portrait("#7a3e9d"),
    },
    {
      login: "linus",
      name: "Linus Torvalds",
      avatarUrl: portrait("#1f7a4d"),
    },
  ],
  reviewerCandidates: [
    {
      login: "barbara-liskov",
      name: "Barbara Liskov",
      avatarUrl: portrait("#b4540a"),
    },
    { login: "ken", name: null, avatarUrl: portrait("#0b6b8a") },
    {
      login: "margaret-hamilton-apollo",
      name: "Margaret Hamilton",
      avatarUrl: portrait("#a3324b"),
    },
  ],
  teamCandidates: [
    { slug: "checkout", name: "Checkout", avatarUrl: portrait("#3c4c9c") },
    { slug: "platform", name: "Platform", avatarUrl: null },
  ],
};

const withPullRequest = (
  pullRequest: Partial<PullRequestDetail>,
): typeof fixtures.detail => ({
  ...fixtures.detail,
  pullRequest: {
    ...fixtures.detail.pullRequest,
    requestedReviewers: [
      { kind: "user", login: "linus", avatarUrl: portrait("#1f7a4d") },
      {
        kind: "team",
        slug: "checkout",
        name: "Checkout",
        avatarUrl: portrait("#3c4c9c"),
      },
    ],
    ...pullRequest,
  },
});

const onEdit = fn(() => Promise.resolve());

const meta = {
  component: Reviewers,
  parameters: {
    componentSubtitle:
      "The reviewers of a pull request, with a picker to ask people and teams",
  },
  args: { detail: withPullRequest({}), candidates, onEdit },
  decorators: [
    (RenderedStory): ReactElement => (
      <View className="w-[320px]">
        <RenderedStory />
      </View>
    ),
  ],
} satisfies Meta<typeof Reviewers>;

export default meta;

type ReviewersStory = StoryObj<typeof Reviewers>;

export const PreviewStory: ReviewersStory = { name: "Reviewers Preview" };

export const VariantsStory: ReviewersStory = {
  name: "Reviewers Variants",
  render: () => (
    <Story>
      <Story.Section title="a person and a team asked">
        <Reviewers
          detail={withPullRequest({})}
          candidates={candidates}
          onEdit={onEdit}
        />
      </Story.Section>
      <Story.Section title="no one asked">
        <Reviewers
          detail={withPullRequest({ requestedReviewers: [], reviews: [] })}
          candidates={candidates}
          onEdit={onEdit}
        />
      </Story.Section>
      <Story.Section title="read-only">
        <Reviewers
          detail={withPullRequest({ viewerCanUpdate: false })}
          candidates={candidates}
          onEdit={onEdit}
        />
      </Story.Section>
    </Story>
  ),
};

const openPicker = async (
  canvasElement: HTMLElement,
): Promise<ReturnType<typeof within>> => {
  await userEvent.click(
    await within(canvasElement).findByRole("button", {
      name: "Edit the requested reviewers",
    }),
  );
  return within(
    await within(canvasElement.ownerDocument.body).findByRole("dialog", {
      name: "Reviewers",
    }),
  );
};

/** Ends with the panel open, two changes pending. */
export const OpenPickerStory: ReviewersStory = {
  name: "Reviewers Open Picker",
  decorators: [
    (RenderedStory): ReactElement => (
      <View className="min-h-[520px]">
        <RenderedStory />
      </View>
    ),
  ],
  play: async ({ canvasElement }) => {
    const panel = await openPicker(canvasElement);
    await expect(panel.getAllByRole("option", { selected: true })).toHaveLength(
      2,
    );
    // those already asked lead their group
    await expect(panel.getAllByRole("option")[0]).toHaveAccessibleName("linus");
    await userEvent.click(panel.getByRole("option", { name: "ghopper" }));
    await userEvent.click(
      panel.getByRole("option", { name: "barbara-liskov" }),
    );
  },
};

/** Ends with the edit being sent, and a review being asked again. */
export const SavingStory: ReviewersStory = {
  name: "Reviewers Saving",
  args: {
    // grace answered: someone else may ask them again
    detail: { ...withPullRequest({}), viewer: "ada" },
    onEdit: () => new Promise<void>(() => {}),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const panel = await openPicker(canvasElement);
    await userEvent.click(panel.getByRole("option", { name: "ken" }));
    await userEvent.click(canvas.getByText("Reviewers"));
    const edit = canvas.getByRole("button", {
      name: "Edit the requested reviewers",
    });
    await waitFor(async () => {
      await expect(edit).toHaveAttribute("aria-busy", "true");
    });
    await userEvent.click(edit);
    await expect(edit).toHaveAttribute("aria-expanded", "false");

    const rerequest = canvas.getByRole("button", {
      name: "Re-request a review from grace",
    });
    await userEvent.click(rerequest);
    await expect(rerequest).toHaveAttribute("aria-busy", "true");
  },
};

const edits = fn<(edit: unknown) => Promise<void>>();

export const PickerTestsStory: ReviewersStory = {
  name: "Reviewers Picker Tests",
  args: { onEdit: edits },
  play: async ({ canvasElement }) => {
    edits.mockReset();
    edits.mockResolvedValue();
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const closed = async (): Promise<void> => {
      await waitFor(async () => {
        await expect(body.queryByRole("dialog")).toBe(null);
      });
    };

    // Escape asks no one
    let panel = await openPicker(canvasElement);
    await userEvent.click(panel.getByRole("option", { name: "ken" }));
    await userEvent.keyboard("{Escape}");
    await closed();
    await expect(edits).not.toHaveBeenCalled();

    // found by real name; a press beside the panel is one edit
    panel = await openPicker(canvasElement);
    await userEvent.type(panel.getByRole("combobox"), "liskov");
    await expect(panel.getAllByRole("option")).toHaveLength(1);
    await userEvent.keyboard("{Enter}");
    await userEvent.clear(panel.getByRole("combobox"));
    await userEvent.click(panel.getByRole("option", { name: "Checkout" }));
    await userEvent.click(panel.getByRole("option", { name: "Platform" }));
    await userEvent.click(canvas.getByText("Reviewers"));
    await closed();
    await expect(edits).toHaveBeenCalledTimes(1);
    await expect(edits).toHaveBeenLastCalledWith({
      kind: "reviewers",
      add: ["barbara-liskov"],
      remove: [],
      addTeams: ["platform"],
      removeTeams: ["checkout"],
    });

    // GitHub's refusal shows in the section, the panel being closed
    edits.mockRejectedValue(new Error("Reviews may only be requested"));
    panel = await openPicker(canvasElement);
    await userEvent.click(panel.getByRole("option", { name: "ken" }));
    await userEvent.click(canvas.getByText("Reviewers"));
    const refusal = await canvas.findByText(/Reviews may only be requested/);
    await waitFor(async () => {
      await expect(refusal).toBeVisible();
    });
  },
};
