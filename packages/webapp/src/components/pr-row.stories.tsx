import type { PrSummary } from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { PressableListItem } from "alouette";
import { expect, fn, userEvent, within } from "storybook/test";
import { PrRow } from "#/components/pr-row.tsx";
import { Story } from "#storybook/Story.tsx";

// Inlined, so the stories read nothing from the network.
const portrait = (color: string): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40"><rect width="40" height="40" fill="${color}"/><circle cx="20" cy="15" r="7" fill="#fff"/><circle cx="20" cy="40" r="14" fill="#fff"/></svg>`,
  )}`;

const basePr: PrSummary = {
  _id: "pr-412",
  orgLogin: "reviewflow",
  repoName: "reviewflow",
  number: 412,
  title: "Fix flaky worker retry loop",
  url: "https://github.com/reviewflow/reviewflow/pull/412",
  isDraft: false,
  checks: { conclusion: "passed", runningCount: 0, failedNames: [] },
  lintFailed: false,
  statusLinks: [],
  headRef: null,
  headSha: "0123abc",
  labels: [],
  reviewState: null,
  approvedBy: [],
  changesRequestedBy: [],
  requestedReviewers: [],
  requestedTeams: [],
  reRequestedReviewers: [],
  assignees: [],
  creator: { id: 9, login: "frank", avatarUrl: portrait("#7a3e9d") },
  changes: { changedFiles: 5, additions: 120, deletions: 8, commits: 3 },
  unresolvedThreads: null,
  canEnableAutoMerge: false,
  autoMergeSkipCi: null,
  isReadyToMerge: false,
  reviewersToAskAgain: [],
  openedAt: new Date("2026-01-05T15:04:00Z"),
};

const buildPr = (overrides: Partial<PrSummary>): PrSummary => ({
  ...basePr,
  ...overrides,
});

const failingPr = buildPr({
  checks: {
    conclusion: "failed",
    runningCount: 0,
    failedNames: ["ci/build", "lint"],
  },
});

const linkedCheckPr = buildPr({
  checks: {
    conclusion: "failed",
    runningCount: 0,
    failedNames: ["ci/build", "lint"],
    failedChecksAndStatuses: [
      {
        name: "ci/build",
        url: "https://github.com/reviewflow/reviewflow/actions/runs/1",
      },
      { name: "lint", url: null },
    ],
  },
});

const onPressRow = fn();

const meta = {
  component: PrRow,
  parameters: {
    componentSubtitle: "One pull request in a bucket list",
  },
  args: {
    pr: failingPr,
  },
} satisfies Meta<typeof PrRow>;

export default meta;

export const PreviewStory: StoryObj<typeof PrRow> = {
  name: "PrRow Preview",
};

export const VariantsStory: StoryObj<typeof PrRow> = {
  name: "PrRow Variants",
  render: () => (
    <Story>
      <Story.Section title="author without a picture">
        <PrRow pr={buildPr({ creator: { id: 9, login: "frank" } })} />
      </Story.Section>
      <Story.Section title="nothing to report">
        <PrRow
          pr={buildPr({
            checks: {
              conclusion: "unknown",
              runningCount: 0,
              failedNames: [],
            },
            changes: undefined,
          })}
        />
      </Story.Section>

      <Story.Section title="checks passed">
        <PrRow pr={basePr} />
      </Story.Section>

      <Story.Section title="checks passed, hidden by the section">
        <PrRow pr={basePr} showPassedChecks={false} />
      </Story.Section>

      <Story.Section title="checks running">
        <PrRow
          pr={buildPr({
            checks: {
              conclusion: "in-progress",
              runningCount: 3,
              failedNames: [],
            },
          })}
        />
      </Story.Section>

      <Story.Section title="checks failed">
        <PrRow pr={failingPr} />
      </Story.Section>

      <Story.Section title="failed checks, one with a link">
        <PrRow pr={linkedCheckPr} />
      </Story.Section>

      <Story.Section title="checks failed and pr lint failed">
        <PrRow pr={buildPr({ ...failingPr, lintFailed: true })} />
      </Story.Section>

      <Story.Section title="more failed checks than the cap">
        <PrRow
          pr={buildPr({
            checks: {
              conclusion: "failed",
              runningCount: 0,
              failedNames: [
                "ci/build",
                "ci/test",
                "ci/e2e",
                "ci/lint",
                "ci/types",
                "ci/bundle",
                "ci/audit",
                "ci/licenses",
                "ci/deploy",
                "netlify",
                "codecov",
              ],
            },
          })}
        />
      </Story.Section>

      <Story.Section title="draft">
        <PrRow pr={buildPr({ isDraft: true })} />
      </Story.Section>

      <Story.Section title="draft, hidden by the section">
        <PrRow pr={buildPr({ isDraft: true })} showDraft={false} />
      </Story.Section>

      <Story.Section title="changes requested">
        <PrRow
          pr={buildPr({
            changesRequestedBy: [
              { id: 1, login: "bob" },
              { id: 2, login: "carol" },
            ],
          })}
        />
      </Story.Section>

      <Story.Section title="approved, dated by its approval">
        <PrRow
          pr={buildPr({
            approvedBy: [
              { id: 7, login: "dan" },
              { id: 8, login: "erin" },
            ],
            approvedAt: new Date("2026-01-06T09:12:00Z"),
          })}
        />
      </Story.Section>

      <Story.Section title="no date at all">
        <PrRow pr={buildPr({ openedAt: undefined })} />
      </Story.Section>

      <Story.Section title="approved and awaiting reviewers">
        <PrRow
          pr={buildPr({
            approvedBy: [
              { id: 7, login: "dan" },
              { id: 8, login: "erin" },
            ],
            requestedReviewers: [
              { id: 1, login: "alice" },
              { id: 2, login: "bob" },
            ],
            requestedTeams: ["core"],
          })}
        />
      </Story.Section>

      <Story.Section title="owners, assigned away from its author">
        <PrRow
          pr={buildPr({
            assignees: [
              { id: 3, login: "bob" },
              { id: 4, login: "carol" },
            ],
          })}
        />
      </Story.Section>

      <Story.Section title="owners, author among several assignees">
        <PrRow
          pr={buildPr({
            assignees: [
              { id: 9, login: "frank" },
              { id: 3, login: "bob" },
            ],
          })}
        />
      </Story.Section>

      <Story.Section title="owners, assigned to its own author">
        <PrRow pr={buildPr({ assignees: [{ id: 9, login: "frank" }] })} />
      </Story.Section>

      <Story.Section title="owners, no assignee at all">
        <PrRow pr={buildPr({ assignees: [] })} />
      </Story.Section>

      <Story.Section title="owners, the viewer alongside someone else">
        <PrRow
          pr={buildPr({
            assignees: [
              { id: 3, login: "chris" },
              { id: 4, login: "carol" },
            ],
          })}
          currentUserLogin="chris"
        />
      </Story.Section>

      <Story.Section title="owners hidden, the pull request is only the viewer's">
        <PrRow
          pr={buildPr({
            creator: { id: 3, login: "chris" },
            assignees: [{ id: 3, login: "chris" }],
          })}
          currentUserLogin="chris"
        />
      </Story.Section>

      <Story.Section title="the viewer among the awaited reviewers">
        <PrRow
          pr={buildPr({
            requestedReviewers: [
              { id: 1, login: "chris" },
              { id: 2, login: "alice" },
            ],
            requestedTeams: ["core"],
          })}
          currentUserLogin="chris"
        />
      </Story.Section>

      <Story.Section title="requested verb, someone else's pull request">
        <PrRow
          pr={buildPr({
            requestedReviewers: [
              { id: 1, login: "chris" },
              { id: 2, login: "alice" },
            ],
          })}
          reviewRequestVerb="requested"
          currentUserLogin="chris"
        />
      </Story.Section>

      <Story.Section title="many reviewers, uncapped">
        <PrRow
          pr={buildPr({
            requestedReviewers: [
              { id: 1, login: "alice" },
              { id: 2, login: "bob" },
              { id: 3, login: "carol" },
              { id: 4, login: "dan" },
              { id: 5, login: "erin" },
            ],
            requestedTeams: ["core", "platform", "design"],
          })}
        />
      </Story.Section>

      <Story.Section title="asked again of someone else">
        <PrRow
          pr={buildPr({
            reRequestedReviewers: [{ id: 2, login: "alice" }],
            requestedReviewers: [{ id: 1, login: "chris" }],
          })}
          reviewRequestVerb="requested"
          currentUserLogin="chris"
        />
      </Story.Section>

      <Story.Section title="asked again of the viewer, among others">
        <PrRow
          pr={buildPr({
            reRequestedReviewers: [
              { id: 1, login: "chris" },
              { id: 2, login: "alice" },
            ],
          })}
          currentUserLogin="chris"
        />
      </Story.Section>

      <Story.Section title="asked again, hidden by the section">
        <PrRow
          pr={buildPr({ reRequestedReviewers: [{ id: 1, login: "chris" }] })}
          showReRequests={false}
          currentUserLogin="chris"
        />
      </Story.Section>

      <Story.Section title="one unresolved thread">
        <PrRow pr={buildPr({ unresolvedThreads: 1 })} />
      </Story.Section>

      <Story.Section title="several unresolved threads">
        <PrRow pr={buildPr({ unresolvedThreads: 4 })} />
      </Story.Section>

      <Story.Section title="no unresolved thread">
        <PrRow pr={buildPr({ unresolvedThreads: 0 })} />
      </Story.Section>

      <Story.Section title="one status link">
        <PrRow
          pr={buildPr({
            statusLinks: [
              {
                name: "notion-ticket",
                label: "GEN-1234",
                url: "https://www.notion.so/reviewflow/GEN-1234",
                type: "success",
              },
            ],
          })}
        />
      </Story.Section>

      <Story.Section title="several status links, a failing one dropped">
        <PrRow
          pr={buildPr({
            statusLinks: [
              {
                name: "notion-ticket",
                label: "GEN-1234",
                url: "https://www.notion.so/reviewflow/GEN-1234",
                type: "success",
              },
              {
                name: "preview",
                label: "preview",
                url: "https://preview.example.com",
                type: "success",
              },
              {
                name: "lint-pr",
                label: "Title does not match conventional commit.",
                url: "https://www.conventionalcommits.org/",
                type: "failure",
              },
            ],
          })}
        />
      </Story.Section>

      <Story.Section title="every state at once">
        <PrRow
          pr={buildPr({
            isDraft: true,
            lintFailed: true,
            checks: {
              conclusion: "failed",
              runningCount: 0,
              failedNames: ["ci/build", "lint"],
            },
            statusLinks: [
              {
                name: "notion-ticket",
                label: "GEN-1234",
                url: "https://www.notion.so/reviewflow/GEN-1234",
                type: "success",
              },
            ],
            approvedBy: [{ id: 7, login: "dan" }],
            changesRequestedBy: [{ id: 1, login: "bob" }],
            requestedReviewers: [{ id: 2, login: "carol" }],
            requestedTeams: ["core"],
            reRequestedReviewers: [{ id: 5, login: "erin" }],
            unresolvedThreads: 2,
          })}
        />
      </Story.Section>

      <Story.Section title="long title">
        <PrRow
          pr={buildPr({
            title:
              "refactor: move the pull request summary derivation into core so the slack home and the webapp stop drifting",
          })}
        />
      </Story.Section>
    </Story>
  ),
};

export const FailedCheckLinkStory: StoryObj<typeof PrRow> = {
  name: "PrRow failed check link",
  render: () => (
    <Story>
      <PressableListItem aria-label="Open pull request" onPress={onPressRow}>
        <PrRow pr={linkedCheckPr} />
      </PressableListItem>
    </Story>
  ),
  play: async ({ canvasElement }) => {
    onPressRow.mockClear();
    const canvas = within(canvasElement);
    const link = await canvas.findByRole("link", {
      name: "Open check ci/build",
    });

    await expect(link).toHaveAttribute("target", "_blank");
    await expect(
      canvas.queryByRole("link", { name: "Open check lint" }),
    ).toBeNull();

    // the press is what is tested, not the navigation
    link.addEventListener("click", (event) => {
      event.preventDefault();
    });
    await userEvent.click(link);

    await expect(onPressRow).not.toHaveBeenCalled();
  },
};
