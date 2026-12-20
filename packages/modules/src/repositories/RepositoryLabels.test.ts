import { describe, expect, test } from "vitest";
import type { AccountLabels } from "../account-options/AccountLabels.ts";
import { describeRepositoryLabels } from "./RepositoryLabels.ts";

const accountLabels: AccountLabels = {
  roles: {
    "merge/automerge": { name: "automerge", color: "#238636" },
    "merge/skip-ci": { name: "skip-ci", color: "#A5D6FF" },
  },
  extra: [
    { name: "bug", color: "#d44148", description: "Something isn't working" },
    { name: "docs", color: "#d6baf9" },
  ],
  toRemove: ["wontfix"],
};

describe("describeRepositoryLabels", () => {
  test("links each label of the repository to the account's labels", () => {
    const described = describeRepositoryLabels({
      labels: [
        {
          id: 1,
          name: "previous automerge",
          color: "238636",
          description: "Synced by reviewflow for merge/automerge",
        },
        {
          id: 2,
          name: "Bug",
          color: "D44148",
          description: "Something isn't working - Synced by reviewflow",
        },
        { id: 3, name: "wontfix", color: "ffffff", description: null },
        { id: 4, name: "dependencies", color: "0366d6" },
        {
          id: 5,
          name: "skip-ci",
          color: "a5d6ff",
          description: "Synced by reviewflow for merge/skip-ci",
        },
      ],
      labelRoles: { "merge/automerge": 1 },
      accountLabels,
      syncPending: true,
    });

    expect(described).toEqual({
      labels: [
        {
          id: 2,
          name: "Bug",
          color: "#d44148",
          description: "Something isn't working - Synced by reviewflow",
          config: { kind: "extra", upToDate: false },
        },
        {
          id: 4,
          name: "dependencies",
          color: "#0366d6",
          description: null,
          config: null,
        },
        {
          id: 1,
          name: "previous automerge",
          color: "#238636",
          description: "Synced by reviewflow for merge/automerge",
          config: { kind: "role", role: "merge/automerge", upToDate: false },
        },
        {
          id: 5,
          name: "skip-ci",
          color: "#a5d6ff",
          description: "Synced by reviewflow for merge/skip-ci",
          config: { kind: "role", role: "merge/skip-ci", upToDate: true },
        },
        {
          id: 3,
          name: "wontfix",
          color: "#ffffff",
          description: null,
          config: { kind: "toRemove" },
        },
      ],
      missing: [{ definition: { name: "docs", color: "#d6baf9" } }],
      syncPending: true,
    });
  });

  test("gives a role the label with its name before the one it was synced with", () => {
    const described = describeRepositoryLabels({
      labels: [
        { id: 2, name: "a renamed", color: "238636" },
        { id: 1, name: "automerge", color: "238636" },
      ],
      labelRoles: { "merge/automerge": 2 },
      accountLabels: { roles: accountLabels.roles, extra: [], toRemove: [] },
      syncPending: false,
    });

    expect(
      described.labels.map(({ id, config }) => [id, config?.kind]),
    ).toEqual([
      [2, undefined],
      [1, "role"],
    ]);
  });
});
