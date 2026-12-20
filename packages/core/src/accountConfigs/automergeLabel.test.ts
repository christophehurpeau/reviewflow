import { describe, expect, it } from "vitest";
import type { AccountLabels } from "@reviewflow/modules";
import { defaultAccountLabels } from "@reviewflow/modules";
import { automergeLabel } from "./automergeLabel.ts";

const christophehurpeauId = 302_891;

const labels: AccountLabels = {
  roles: { "merge/automerge": { name: "automerge", color: "#238636" } },
  extra: [],
  toRemove: [],
};

describe("automergeLabel", () => {
  it("is the name of the labels' automerge role", () => {
    expect(automergeLabel(christophehurpeauId, labels)).toBe("automerge");
  });

  it("is null for labels without an automerge role", () => {
    expect(automergeLabel(1, defaultAccountLabels)).toBeNull();
  });
});
