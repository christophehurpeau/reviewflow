import { describe, expect, it } from "vitest";
import type { AccountOptions } from "@reviewflow/modules";
import { defaultAccountOptions } from "@reviewflow/modules";
import { automergeLabel, skipCiLabel } from "./prAccountOptions.ts";

const options: AccountOptions = {
  ...defaultAccountOptions,
  labels: {
    roles: {
      "merge/automerge": { name: "automerge", color: "#238636" },
      "merge/skip-ci": { name: "skip-ci", color: "#a5d6ff" },
    },
    extra: [],
    toRemove: [],
  },
};

describe("automergeLabel", () => {
  it("is the name of the labels' automerge role", () => {
    expect(automergeLabel(options)).toBe("automerge");
  });

  it("is null for labels without an automerge role", () => {
    expect(automergeLabel(defaultAccountOptions)).toBeNull();
  });

  it("is null once automerge is off", () => {
    expect(automergeLabel({ ...options, disableAutoMerge: true })).toBeNull();
  });
});

describe("skipCiLabel", () => {
  it("is the name of the labels' skip-ci role", () => {
    expect(skipCiLabel(options)).toBe("skip-ci");
  });

  it("is null for labels without a skip-ci role, and once automerge is off", () => {
    expect(skipCiLabel(defaultAccountOptions)).toBeNull();
    expect(skipCiLabel({ ...options, disableAutoMerge: true })).toBeNull();
  });
});
