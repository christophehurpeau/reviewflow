import { describe, expect, test, vi } from "vitest";
import type { AccountLabels } from "@reviewflow/modules";
import type { ProbotEvent } from "../events/probot-types.ts";
import type { LabelResponse } from "./initRepoLabels.ts";
import { initRepoLabels } from "./initRepoLabels.ts";

const createLabel = (
  id: number,
  name: string,
  description: string | null = null,
  color = "238636",
): LabelResponse => ({
  id,
  node_id: `MDU6TGFiZWwke${id}`,
  url: `https://api.github.com/repos/reviewflow/reviewflow-test/labels/${name}`,
  name,
  description,
  color,
  default: false,
});

const createLabels = (labels: Partial<AccountLabels>): AccountLabels => ({
  roles: {},
  extra: [],
  toRemove: [],
  ...labels,
});

const automergeRole: AccountLabels["roles"] = {
  "merge/automerge": {
    name: "automerge",
    color: "#238636",
    description: "Auto merge",
  },
};

const createContext = (repoLabels: LabelResponse[]) => {
  let createdId = 998;
  const createLabelMock = vi.fn((options: { name: string; color: string }) => {
    createdId += 1;
    return Promise.resolve({
      data: createLabel(createdId, options.name, null, options.color),
    });
  });
  const updateLabelMock = vi.fn(
    (options: { new_name: string; color: string; description: string }) =>
      Promise.resolve({
        data: createLabel(
          repoLabels[0]!.id,
          options.new_name,
          options.description,
          options.color,
        ),
      }),
  );
  const deleteLabelMock = vi.fn(() => Promise.resolve({}));

  return {
    createLabelMock,
    updateLabelMock,
    deleteLabelMock,
    context: {
      octokit: {
        paginate: () => Promise.resolve(repoLabels),
        rest: {
          issues: {
            listLabelsForRepo: vi.fn(),
            createLabel: createLabelMock,
            updateLabel: updateLabelMock,
            deleteLabel: deleteLabelMock,
          },
        },
      },
      log: { info: vi.fn() },
      repo: (object: object) => ({
        owner: "reviewflow",
        repo: "reviewflow-test",
        ...object,
      }),
    } as unknown as ProbotEvent<"pull_request.opened">,
  };
};

describe("initRepoLabels", () => {
  test("returns every label of the repository, not only the configured ones", async () => {
    const { context } = createContext([
      createLabel(1, "automerge", "Auto merge - Synced by reviewflow"),
      createLabel(2, "dependencies"),
    ]);

    const { labelsRecord, allLabels } = await initRepoLabels(context, {
      labels: createLabels({ roles: automergeRole }),
      storedLabelRoles: undefined,
    });

    expect(Object.keys(labelsRecord)).toEqual(["merge/automerge"]);
    expect(allLabels.map((label) => label.id)).toEqual([1, 2]);
  });

  test("leaves a label differing only by the case of its color", async () => {
    const { context, updateLabelMock } = createContext([
      createLabel(1, "bug", "Synced by reviewflow", "d44148"),
    ]);

    await initRepoLabels(context, {
      labels: createLabels({ extra: [{ name: "bug", color: "#D44148" }] }),
      storedLabelRoles: undefined,
    });

    expect(updateLabelMock).not.toHaveBeenCalled();
  });

  test("renames a role's label found by the id it was last synced with", async () => {
    const { context, updateLabelMock } = createContext([
      createLabel(1, "previous-name", "Auto merge - Synced by reviewflow"),
    ]);

    const { labelsRecord, allLabels } = await initRepoLabels(context, {
      labels: createLabels({ roles: automergeRole }),
      storedLabelRoles: { "merge/automerge": 1 },
    });

    expect(updateLabelMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: "previous-name", new_name: "automerge" }),
    );
    expect(labelsRecord["merge/automerge"]?.id).toBe(1);
    expect(allLabels).toEqual([
      expect.objectContaining({ id: 1, name: "automerge" }),
    ]);
  });

  test("renames a role's label found by the description older syncs wrote", async () => {
    const { context, updateLabelMock } = createContext([
      createLabel(
        1,
        "previous-name",
        "Synced by reviewflow for merge/automerge",
      ),
    ]);

    await initRepoLabels(context, {
      labels: createLabels({ roles: automergeRole }),
      storedLabelRoles: undefined,
    });

    expect(updateLabelMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "previous-name",
        new_name: "automerge",
        description: "Auto merge - Synced by reviewflow",
      }),
    );
  });

  test("creates the labels missing, a role's without description naming it", async () => {
    const { context, createLabelMock } = createContext([]);

    const { allLabels } = await initRepoLabels(context, {
      labels: createLabels({
        roles: { "merge/skip-ci": { name: "skip-ci", color: "#A5D6FF" } },
        extra: [{ name: "bug", color: "#d44148" }],
      }),
      storedLabelRoles: undefined,
    });

    expect(createLabelMock.mock.calls).toEqual([
      [
        expect.objectContaining({
          name: "skip-ci",
          color: "a5d6ff",
          description: "Synced by reviewflow for merge/skip-ci",
        }),
      ],
      [
        expect.objectContaining({
          name: "bug",
          color: "d44148",
          description: "Synced by reviewflow",
        }),
      ],
    ]);
    expect(allLabels).toHaveLength(2);
  });

  test("deletes the labels to remove, whatever the case of their name", async () => {
    const { context, deleteLabelMock } = createContext([
      createLabel(1, "Legacy-Label"),
      createLabel(2, "dependencies"),
    ]);

    const { allLabels } = await initRepoLabels(context, {
      labels: createLabels({ toRemove: ["legacy-label"] }),
      storedLabelRoles: undefined,
    });

    expect(deleteLabelMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Legacy-Label" }),
    );
    expect(allLabels.map((label) => label.id)).toEqual([2]);
  });
});
