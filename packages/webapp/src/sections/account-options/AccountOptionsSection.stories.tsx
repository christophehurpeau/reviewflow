import {
  defaultAccountLabels,
  defaultAccountOptions,
} from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import {
  expect,
  fireEvent,
  fn,
  screen,
  userEvent,
  waitFor,
  within,
} from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { AccountOptionsSection } from "./AccountOptionsSection.tsx";
import {
  accountRepositories,
  allOptionsSummary,
  allOrgOptions,
  defaultsSummary,
  divergedSync,
  orgTeams,
  publicHolidaysCountries,
} from "./accountOptionsFixtures.ts";

const onSave = fn(() => Promise.resolve());
const allOptionsBasedOn = allOptionsSummary.changedBy?.at.getTime();

const meta = {
  component: AccountOptionsSection,
  parameters: {
    componentSubtitle:
      "The options of an account, read by its members and edited by its owners",
  },
  args: {
    accountLogin: "reviewflow",
    summary: {
      _id: 100,
      accountType: "Organization",
      options: {
        ...defaultAccountOptions,
        autoAssignToCreator: true,
        cleanTitle: true,
        lintPullRequestTitleWithConventionalCommit: false,
        requiresReviewRequest: false,
        labels: defaultAccountLabels,
      },
      viewerCanEdit: true,
    },
    repositories: accountRepositories,
    teams: orgTeams,
    publicHolidaysCountries,
    onSave,
  },
} satisfies Meta<typeof AccountOptionsSection>;

export default meta;

export const PreviewStory: StoryObj<typeof meta> = {
  name: "AccountOptionsSection Preview",
};

export const VariantsStory: StoryObj<typeof meta> = {
  name: "AccountOptionsSection Variants",
  render: () => (
    <Story>
      <Story.Section title="owner, defaults">
        <AccountOptionsSection
          accountLogin="reviewflow"
          summary={defaultsSummary}
          repositories={accountRepositories}
          publicHolidaysCountries={publicHolidaysCountries}
          teams={orgTeams}
          onSave={onSave}
        />
      </Story.Section>
      <Story.Section title="owner, every option set">
        <AccountOptionsSection
          accountLogin="reviewflow"
          summary={allOptionsSummary}
          repositories={accountRepositories}
          publicHolidaysCountries={publicHolidaysCountries}
          teams={orgTeams}
          onSave={onSave}
        />
      </Story.Section>
      <Story.Section title="member: read-only">
        <AccountOptionsSection
          accountLogin="reviewflow"
          summary={{ ...allOptionsSummary, viewerCanEdit: false }}
          repositories={accountRepositories}
          publicHolidaysCountries={publicHolidaysCountries}
          teams={orgTeams}
          onSave={onSave}
        />
      </Story.Section>
      <Story.Section title="personal account, changed through the repository">
        <AccountOptionsSection
          accountLogin="octocat"
          summary={{
            _id: 200,
            accountType: "User",
            options: {
              ...allOrgOptions,
              cleanTitle: false,
              lintPullRequestTitleWithConventionalCommit: true,
              approveOnLabel: [
                {
                  labelNames: ["risk: low", "docs"],
                  repositories: [{ id: 2, name: "webapp" }],
                },
              ],
              autoApproveLabel: {
                authors: [{ id: 29_139_614, login: "renovate[bot]" }],
              },
            },
            changedBy: {
              login: "octocat",
              at: new Date("2026-12-13T18:00:00Z"),
              via: "repository",
            },
            viewerCanEdit: true,
          }}
          repositories={accountRepositories}
          publicHolidaysCountries={publicHolidaysCountries}
          teams={[]}
          onSave={onSave}
        />
      </Story.Section>
      <Story.Section title="copied from the code config">
        <AccountOptionsSection
          accountLogin="reviewflow"
          summary={{
            ...allOptionsSummary,
            changedBy: {
              login: "reviewflow",
              at: new Date("2026-12-01T00:00:00Z"),
              via: "migration",
            },
          }}
          repositories={accountRepositories}
          publicHolidaysCountries={publicHolidaysCountries}
          teams={orgTeams}
          onSave={onSave}
        />
      </Story.Section>
      <Story.Section title="divergence: saves blocked">
        <AccountOptionsSection
          accountLogin="reviewflow"
          summary={{ ...allOptionsSummary, repositorySync: divergedSync }}
          repositories={accountRepositories}
          publicHolidaysCountries={publicHolidaysCountries}
          teams={orgTeams}
          onSave={onSave}
        />
      </Story.Section>
      <Story.Section title="a stored repository archived since">
        <AccountOptionsSection
          accountLogin="reviewflow"
          summary={{
            ...allOptionsSummary,
            options: {
              ...allOrgOptions,
              lintPullRequestTitleWithConventionalCommit: [
                { id: 4, name: "legacy-api" },
              ],
            },
          }}
          repositories={accountRepositories}
          publicHolidaysCountries={publicHolidaysCountries}
          teams={orgTeams}
          onSave={onSave}
        />
      </Story.Section>
    </Story>
  ),
};

interface OptionsCard {
  editLabel: string;
  modalName: string;
}

const titlesCard: OptionsCard = {
  editLabel: "Edit the title options",
  modalName: "Titles in reviewflow",
};

const approveOnLabelCard: OptionsCard = {
  editLabel: "Edit the approve on label rules",
  modalName: "Approve on label in reviewflow",
};

/**
 * The modal is in the document before it shows: react-native-web mounts it at
 * opacity 0 and fades it in from the next render, so nothing inside it is
 * visible until then.
 */
async function openEditor(
  canvasElement: HTMLElement,
  { editLabel, modalName }: OptionsCard,
): Promise<HTMLElement> {
  await userEvent.click(within(canvasElement).getByLabelText(editLabel));
  const dialog = await screen.findByRole("dialog", { name: modalName });
  await waitFor(async () => {
    await expect(dialog).toBeVisible();
  });
  return dialog;
}

async function save(dialog: HTMLElement): Promise<void> {
  await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
}

async function expectClosed({ modalName }: OptionsCard): Promise<void> {
  await waitFor(async () => {
    await expect(
      screen.queryByRole("dialog", { name: modalName }),
    ).not.toBeInTheDocument();
  });
}

const onSaveRoundTrip = fn(() => Promise.resolve());

export const RoundTripStory: StoryObj<typeof meta> = {
  name: "AccountOptionsSection Saved as stored",
  args: { summary: allOptionsSummary, onSave: onSaveRoundTrip },
  play: async ({ canvasElement }) => {
    onSaveRoundTrip.mockClear();
    await save(await openEditor(canvasElement, approveOnLabelCard));
    await expectClosed(approveOnLabelCard);
    await expect(onSaveRoundTrip).toHaveBeenCalledWith(
      allOrgOptions,
      allOptionsBasedOn,
    );
  },
};

const onSaveRuleRemoved = fn(() => Promise.resolve());

export const RuleRemovedStory: StoryObj<typeof meta> = {
  name: "AccountOptionsSection Rule added then removed again",
  args: { summary: defaultsSummary, onSave: onSaveRuleRemoved },
  play: async ({ canvasElement }) => {
    onSaveRuleRemoved.mockClear();
    const dialog = await openEditor(canvasElement, approveOnLabelCard);
    // its empty label is required while shown, not once removed again
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add a rule" }),
    );
    await expect(
      await within(dialog).findByRole("button", { name: "Add a label" }),
    ).toBeVisible();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove Rules 1" }),
    );
    await save(dialog);
    await expectClosed(approveOnLabelCard);
    await expect(onSaveRuleRemoved).toHaveBeenCalledWith(
      defaultsSummary.options,
      null,
    );
  },
};

const onSaveArchived = fn(() => Promise.resolve());
const archivedError =
  "Remove legacy-api: an archived repository cannot be saved.";

const failureIconOf = (dialog: HTMLElement): Element | null =>
  within(dialog)
    .getByRole("button", { name: "Save" })
    .querySelector('[data-theme$="_danger"]');

export const ArchivedRepositoryStory: StoryObj<typeof meta> = {
  name: "AccountOptionsSection Archived repository removed before saving",
  args: {
    summary: {
      ...defaultsSummary,
      options: {
        ...defaultsSummary.options,
        lintPullRequestTitleWithConventionalCommit: [
          { id: 1, name: "api" },
          { id: 4, name: "legacy-api" },
        ],
      },
    },
    onSave: onSaveArchived,
  },
  play: async ({ canvasElement }) => {
    onSaveArchived.mockClear();
    const dialog = await openEditor(canvasElement, titlesCard);
    await save(dialog);
    await expect(await within(dialog).findByText(archivedError)).toBeVisible();
    await expect(onSaveArchived).not.toHaveBeenCalled();
    await waitFor(async () => {
      await expect(failureIconOf(dialog)).not.toBeNull();
    });

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove legacy-api" }),
    );
    // a failed submit's button ignores presses while it shows the failure icon
    await waitFor(
      async () => {
        await expect(failureIconOf(dialog)).toBeNull();
      },
      { timeout: 6000 },
    );
    await save(dialog);
    await expectClosed(titlesCard);
    await expect(onSaveArchived).toHaveBeenCalledWith(
      {
        ...defaultsSummary.options,
        lintPullRequestTitleWithConventionalCommit: [{ id: 1, name: "api" }],
      },
      null,
    );
  },
};

const labelsCard: OptionsCard = {
  editLabel: "Edit the labels",
  modalName: "Labels in reviewflow",
};

const onSaveLabelsRoundTrip = fn(() => Promise.resolve());

export const LabelsRoundTripStory: StoryObj<typeof meta> = {
  name: "AccountOptionsSection Labels saved as stored",
  args: { summary: allOptionsSummary, onSave: onSaveLabelsRoundTrip },
  play: async ({ canvasElement }) => {
    onSaveLabelsRoundTrip.mockClear();
    await save(await openEditor(canvasElement, labelsCard));
    await expectClosed(labelsCard);
    await expect(onSaveLabelsRoundTrip).toHaveBeenCalledWith(
      allOrgOptions,
      allOptionsBasedOn,
    );
  },
};

const onSaveRoleEnabled = fn(() => Promise.resolve());

export const LabelRoleEnabledStory: StoryObj<typeof meta> = {
  name: "AccountOptionsSection Label role enabled",
  args: { summary: defaultsSummary, onSave: onSaveRoleEnabled },
  play: async ({ canvasElement }) => {
    onSaveRoleEnabled.mockClear();
    const dialog = await openEditor(canvasElement, labelsCard);
    const role = within(dialog).getByRole("group", { name: "Update branch" });
    await userEvent.click(within(role).getByRole("checkbox"));
    await userEvent.type(
      await within(role).findByLabelText("Name"),
      "update branch",
    );
    // the browser's picker writes the colour as an input event would
    fireEvent.input(within(role).getByLabelText("Pick the color"), {
      target: { value: "#1f6feb" },
    });
    await expect(within(role).getByLabelText("Color")).toHaveValue("#1f6feb");
    await save(dialog);
    await expectClosed(labelsCard);
    await expect(onSaveRoleEnabled).toHaveBeenCalledWith(
      {
        ...defaultsSummary.options,
        labels: {
          ...defaultsSummary.options.labels,
          roles: {
            ...defaultsSummary.options.labels.roles,
            "merge/update-branch": { name: "update branch", color: "#1f6feb" },
          },
        },
      },
      null,
    );
  },
};

const commentCard: OptionsCard = {
  editLabel: "Edit the default options of the pull request comment",
  modalName: "Pull request comment in reviewflow",
};

const onSaveCommentDefaults = fn(() => Promise.resolve());

export const CommentDefaultsChangedStory: StoryObj<typeof meta> = {
  name: "AccountOptionsSection Pull request comment default changed",
  args: { summary: defaultsSummary, onSave: onSaveCommentDefaults },
  play: async ({ canvasElement }) => {
    onSaveCommentDefaults.mockClear();
    const dialog = await openEditor(canvasElement, commentCard);
    await userEvent.click(
      within(dialog).getByRole("checkbox", {
        name: "Delete the branch once merged, unless it comes from a fork",
      }),
    );
    await save(dialog);
    await expectClosed(commentCard);
    await expect(onSaveCommentDefaults).toHaveBeenCalledWith(
      {
        ...defaultsSummary.options,
        prDefaultOptions: {
          ...defaultsSummary.options.prDefaultOptions,
          deleteAfterMerge: false,
        },
      },
      null,
    );
  },
};

const repositoriesCard: OptionsCard = {
  editLabel: "Edit the ignored repositories",
  modalName: "Repositories in reviewflow",
};

const onSaveIgnoredRepository = fn(() => Promise.resolve());

export const IgnoredRepositoryAddedStory: StoryObj<typeof meta> = {
  name: "AccountOptionsSection Ignored repository pattern added",
  args: { summary: allOptionsSummary, onSave: onSaveIgnoredRepository },
  play: async ({ canvasElement }) => {
    onSaveIgnoredRepository.mockClear();
    const dialog = await openEditor(canvasElement, repositoriesCard);
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add a pattern" }),
    );
    await userEvent.type(
      await within(dialog).findByLabelText("Ignored repositories 3"),
      "legacy-*",
    );
    await save(dialog);
    await expectClosed(repositoriesCard);
    await expect(onSaveIgnoredRepository).toHaveBeenCalledWith(
      {
        ...allOrgOptions,
        ignoredRepositories: ["infra-*", "devenv", "legacy-*"],
      },
      allOptionsBasedOn,
    );
  },
};

const automergeCard: OptionsCard = {
  editLabel: "Edit the automerge options",
  modalName: "Automerge in reviewflow",
};

const onSaveRestrictionRemoved = fn(() => Promise.resolve());

export const AutomergeRestrictionRemovedStory: StoryObj<typeof meta> = {
  name: "AccountOptionsSection Automerge restriction removed",
  args: { summary: allOptionsSummary, onSave: onSaveRestrictionRemoved },
  play: async ({ canvasElement }) => {
    onSaveRestrictionRemoved.mockClear();
    const dialog = await openEditor(canvasElement, automergeCard);
    await userEvent.click(
      within(dialog).getByRole("checkbox", {
        name: "Wait for the approval of some accounts",
      }),
    );
    await save(dialog);
    await expectClosed(automergeCard);
    const { restrictAutoMergeTo: _restrictAutoMergeTo, ...expected } =
      allOrgOptions;
    await expect(onSaveRestrictionRemoved).toHaveBeenCalledWith(
      expected,
      allOptionsBasedOn,
    );
  },
};

const prLintCard: OptionsCard = {
  editLabel: "Edit the pull request lint",
  modalName: "Pull request lint in reviewflow",
};

const onSaveTitleTicket = fn(() => Promise.resolve());

export const TitleTicketRequiredStory: StoryObj<typeof meta> = {
  name: "AccountOptionsSection Ticket required at the end of titles",
  args: { summary: defaultsSummary, onSave: onSaveTitleTicket },
  play: async ({ canvasElement }) => {
    onSaveTitleTicket.mockClear();
    const dialog = await openEditor(canvasElement, prLintCard);
    await userEvent.click(
      within(dialog).getByRole("checkbox", {
        name: "Require a ticket at the end of titles",
      }),
    );
    await userEvent.type(
      await within(dialog).findByLabelText("Tool"),
      "Linear",
    );
    await userEvent.type(within(dialog).getByLabelText("Example key"), "ENG-0");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Add a link" }),
    );
    await userEvent.type(
      await within(dialog).findByLabelText("URL"),
      "https://linear.app/reviewflow/issue/{{key}",
    );
    await save(dialog);
    await expectClosed(prLintCard);
    await expect(onSaveTitleTicket).toHaveBeenCalledWith(
      {
        ...defaultsSummary.options,
        titleTicket: {
          statusName: "ticket",
          toolName: "Linear",
          noun: "ticket",
          exampleKey: "ENG-0",
          noTicketMarkers: ["[no ticket]"],
          links: [
            { keyPrefix: "", url: "https://linear.app/reviewflow/issue/{key}" },
          ],
          excludedRepositories: [],
        },
      },
      null,
    );
  },
};
