import { describe, expect, it } from "vitest";
import { automergeLabel } from "./automergeLabel.ts";
import { accountConfigs } from "./index.ts";

const christophehurpeauId = 302_891;

describe("automergeLabel", () => {
  it("is the account config's automerge label", () => {
    const configured =
      accountConfigs[christophehurpeauId]?.labels.list["merge/automerge"]?.name;
    expect(configured).toEqual(expect.any(String));
    expect(automergeLabel(christophehurpeauId)).toBe(configured);
  });

  it("is null for an account on the default config, which has none", () => {
    expect(automergeLabel(1)).toBeNull();
  });
});
