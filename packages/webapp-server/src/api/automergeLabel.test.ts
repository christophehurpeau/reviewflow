import { describe, expect, it } from "vitest";
import { accountConfigs } from "@reviewflow/core";
import { automergeLabel } from "./automergeLabel.ts";

describe("automergeLabel", () => {
  it("is the account config's automerge label", () => {
    const configured =
      accountConfigs.christophehurpeau?.labels.list["merge/automerge"]?.name;
    expect(configured).toEqual(expect.any(String));
    expect(automergeLabel("christophehurpeau")).toBe(configured);
  });

  it("is null for an account on the default config, which has none", () => {
    expect(automergeLabel("someone-else")).toBeNull();
  });
});
