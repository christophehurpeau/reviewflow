import type { RepositoryLabels } from "@reviewflow/modules";
import type { Meta, StoryObj } from "@storybook/react-native";
import { Story } from "#storybook/Story.tsx";
import { RepositoryLabelsSection } from "./RepositoryLabelsSection.tsx";

const labels: RepositoryLabels = {
  labels: [
    {
      id: 1,
      name: ":vertical_traffic_light: automerge",
      color: "#238636",
      description: "Synced by reviewflow for merge/automerge",
      config: { kind: "role", role: "merge/automerge", upToDate: true },
    },
    {
      id: 2,
      name: "bot approval",
      color: "#238636",
      description: null,
      config: { kind: "role", role: "review/auto-approve", upToDate: false },
    },
    {
      id: 3,
      name: "bug",
      color: "#d44148",
      description: "Something isn't working - Synced by reviewflow",
      config: { kind: "extra", upToDate: true },
    },
    {
      id: 4,
      name: "documentation",
      color: "#0075ca",
      description: null,
      config: { kind: "extra", upToDate: false },
    },
    {
      id: 5,
      name: "wontfix",
      color: "#ffffff",
      description: "This will not be worked on",
      config: { kind: "toRemove" },
    },
    {
      id: 6,
      name: "dependencies",
      color: "#0366d6",
      description: "Pull requests that update a dependency file",
      config: null,
    },
  ],
  missing: [],
  syncPending: false,
};

const meta = {
  component: RepositoryLabelsSection,
  parameters: {
    componentSubtitle:
      "The labels of a repository and what the account's labels make of them",
  },
  args: { state: { status: "loaded", labels } },
} satisfies Meta<typeof RepositoryLabelsSection>;

export default meta;

export const PreviewStory: StoryObj<typeof meta> = {
  name: "RepositoryLabelsSection Preview",
};

export const VariantsStory: StoryObj<typeof meta> = {
  name: "RepositoryLabelsSection Variants",
  render: () => (
    <Story>
      <Story.Section title="loading">
        <RepositoryLabelsSection state={{ status: "loading" }} />
      </Story.Section>
      <Story.Section title="failed">
        <RepositoryLabelsSection
          state={{ status: "failed", error: new Error("Unknown repository") }}
        />
      </Story.Section>
      <Story.Section title="every kind of label">
        <RepositoryLabelsSection state={{ status: "loaded", labels }} />
      </Story.Section>
      <Story.Section title="sync pending, labels missing">
        <RepositoryLabelsSection
          state={{
            status: "loaded",
            labels: {
              labels: [labels.labels[5]!],
              missing: [
                {
                  role: "merge/automerge",
                  definition: { name: ":soon: automerge", color: "#238636" },
                },
                { definition: { name: "bug", color: "#d44148" } },
              ],
              syncPending: true,
            },
          }}
        />
      </Story.Section>
      <Story.Section title="no label">
        <RepositoryLabelsSection
          state={{
            status: "loaded",
            labels: { labels: [], missing: [], syncPending: false },
          }}
        />
      </Story.Section>
    </Story>
  ),
};
