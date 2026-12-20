import type { Meta, StoryObj } from "@storybook/react-native";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import { Story } from "#storybook/Story.tsx";
import { RepositorySyncSection } from "./RepositorySyncSection.tsx";
import {
  accountRepositories,
  activeSync,
  divergedSync,
} from "./accountOptionsFixtures.ts";

const onSetRepositorySync = fn(() => Promise.resolve());
const onOverwriteRepository = fn(() => Promise.resolve());

const disabledSync = {
  ...activeSync,
  disabled: {
    reason: "the repository was made public",
    at: new Date("2026-12-14T11:05:00Z"),
  },
};

const meta = {
  component: RepositorySyncSection,
  parameters: {
    componentSubtitle:
      "Keeps the options in reviewflow.json of a private repository, both ways",
  },
  args: {
    accountLogin: "reviewflow",
    repositorySync: undefined,
    viewerCanEdit: true,
    repositories: accountRepositories,
    onSetRepositorySync,
    onOverwriteRepository,
  },
} satisfies Meta<typeof RepositorySyncSection>;

export default meta;

export const PreviewStory: StoryObj<typeof meta> = {
  name: "RepositorySyncSection Preview",
};

export const VariantsStory: StoryObj<typeof meta> = {
  name: "RepositorySyncSection Variants",
  render: () => (
    <Story>
      <Story.Section title="owner, not synced">
        <RepositorySyncSection
          viewerCanEdit
          accountLogin="reviewflow"
          repositorySync={undefined}
          repositories={accountRepositories}
          onSetRepositorySync={onSetRepositorySync}
          onOverwriteRepository={onOverwriteRepository}
        />
      </Story.Section>
      <Story.Section title="member, not synced">
        <RepositorySyncSection
          accountLogin="reviewflow"
          repositorySync={undefined}
          viewerCanEdit={false}
          repositories={accountRepositories}
          onSetRepositorySync={onSetRepositorySync}
          onOverwriteRepository={onOverwriteRepository}
        />
      </Story.Section>
      <Story.Section title="owner, active">
        <RepositorySyncSection
          viewerCanEdit
          accountLogin="reviewflow"
          repositorySync={activeSync}
          repositories={accountRepositories}
          onSetRepositorySync={onSetRepositorySync}
          onOverwriteRepository={onOverwriteRepository}
        />
      </Story.Section>
      <Story.Section title="member, active">
        <RepositorySyncSection
          accountLogin="reviewflow"
          repositorySync={activeSync}
          viewerCanEdit={false}
          repositories={accountRepositories}
          onSetRepositorySync={onSetRepositorySync}
          onOverwriteRepository={onOverwriteRepository}
        />
      </Story.Section>
      <Story.Section title="active, last commit unknown">
        <RepositorySyncSection
          viewerCanEdit
          accountLogin="reviewflow"
          repositorySync={{ ...activeSync, commitSha: "" }}
          repositories={accountRepositories}
          onSetRepositorySync={onSetRepositorySync}
          onOverwriteRepository={onOverwriteRepository}
        />
      </Story.Section>
      <Story.Section title="active, synced before the sync time was recorded">
        <RepositorySyncSection
          viewerCanEdit
          accountLogin="reviewflow"
          repositorySync={{ ...activeSync, syncedAt: undefined }}
          repositories={accountRepositories}
          onSetRepositorySync={onSetRepositorySync}
          onOverwriteRepository={onOverwriteRepository}
        />
      </Story.Section>
      <Story.Section title="pending write">
        <RepositorySyncSection
          viewerCanEdit
          accountLogin="reviewflow"
          repositorySync={{ ...activeSync, pending: true }}
          repositories={accountRepositories}
          onSetRepositorySync={onSetRepositorySync}
          onOverwriteRepository={onOverwriteRepository}
        />
      </Story.Section>
      <Story.Section title="owner, disabled">
        <RepositorySyncSection
          viewerCanEdit
          accountLogin="reviewflow"
          repositorySync={disabledSync}
          repositories={accountRepositories}
          onSetRepositorySync={onSetRepositorySync}
          onOverwriteRepository={onOverwriteRepository}
        />
      </Story.Section>
      <Story.Section title="owner, divergence">
        <RepositorySyncSection
          viewerCanEdit
          accountLogin="reviewflow"
          repositorySync={divergedSync}
          repositories={accountRepositories}
          onSetRepositorySync={onSetRepositorySync}
          onOverwriteRepository={onOverwriteRepository}
        />
      </Story.Section>
      <Story.Section title="member, divergence without its commit">
        <RepositorySyncSection
          accountLogin="reviewflow"
          repositorySync={{
            ...activeSync,
            divergence: {
              reason: "reviewflow.json changed while the bot was not notified",
              at: new Date("2026-12-14T15:12:00Z"),
            },
          }}
          viewerCanEdit={false}
          repositories={accountRepositories}
          onSetRepositorySync={onSetRepositorySync}
          onOverwriteRepository={onOverwriteRepository}
        />
      </Story.Section>
      <Story.Section title="commit refused by GitHub">
        <RepositorySyncSection
          viewerCanEdit
          accountLogin="reviewflow"
          repositorySync={{
            ...activeSync,
            writeFailure: {
              reason:
                "Repository rule violations found: Changes must be made through a pull request",
              at: new Date("2026-12-14T16:40:00Z"),
            },
          }}
          repositories={accountRepositories}
          onSetRepositorySync={onSetRepositorySync}
          onOverwriteRepository={onOverwriteRepository}
        />
      </Story.Section>
      <Story.Section title="readme not committed">
        <RepositorySyncSection
          viewerCanEdit
          accountLogin="reviewflow"
          repositorySync={{
            ...activeSync,
            readmeFailure: {
              reason:
                "Repository rule violations found: Changes must be made through a pull request",
              at: new Date("2026-12-14T16:40:00Z"),
            },
          }}
          repositories={accountRepositories}
          onSetRepositorySync={onSetRepositorySync}
          onOverwriteRepository={onOverwriteRepository}
        />
      </Story.Section>
      <Story.Section title="synced with a repository archived since">
        <RepositorySyncSection
          viewerCanEdit
          accountLogin="reviewflow"
          repositorySync={{
            ...activeSync,
            repository: { id: 4, name: "legacy-api" },
          }}
          repositories={accountRepositories}
          onSetRepositorySync={onSetRepositorySync}
          onOverwriteRepository={onOverwriteRepository}
        />
      </Story.Section>
    </Story>
  ),
};

const onOverwriteConfirmed = fn(() => Promise.resolve());
const dialogName = "Overwrite reviewflow.json?";

export const OverwriteStory: StoryObj<typeof meta> = {
  name: "RepositorySyncSection Overwrite after confirmation",
  args: {
    repositorySync: divergedSync,
    onOverwriteRepository: onOverwriteConfirmed,
  },
  play: async ({ canvasElement }) => {
    onOverwriteConfirmed.mockClear();
    const overwrite = within(canvasElement).getByRole("button", {
      name: "Overwrite the repository",
    });

    await userEvent.click(overwrite);
    const cancelled = await screen.findByRole("alertdialog", {
      name: dialogName,
    });
    await userEvent.click(
      within(cancelled).getByRole("button", { name: "Cancel" }),
    );
    await waitFor(async () => {
      await expect(
        screen.queryByRole("alertdialog", { name: dialogName }),
      ).not.toBeInTheDocument();
    });
    await expect(onOverwriteConfirmed).not.toHaveBeenCalled();

    await userEvent.click(overwrite);
    const confirmed = await screen.findByRole("alertdialog", {
      name: dialogName,
    });
    await userEvent.click(
      within(confirmed).getByRole("button", { name: "Overwrite" }),
    );
    await waitFor(async () => {
      await expect(onOverwriteConfirmed).toHaveBeenCalledOnce();
    });
  },
};
