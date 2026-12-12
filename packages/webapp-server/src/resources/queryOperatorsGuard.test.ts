import { describe, expect, it, vi } from "vitest";
import type { ServiceResource } from "liwi-resources-server";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { withoutQueryOperators } from "./queryOperatorsGuard.ts";

const createResource = () => {
  const query = vi.fn(() => "query");
  const operation = vi.fn(() => Promise.resolve("done"));
  const resource = {
    queries: { queryThing: query },
    operations: { doThing: operation },
  } as unknown as ServiceResource<any, AuthenticatedWsUser>;
  return { resource, query, operation };
};

describe("withoutQueryOperators", () => {
  it("passes plain params through, dates and arrays included", async () => {
    const { resource, query, operation } = createResource();
    const guarded = withoutQueryOperators(resource);
    const params = {
      orgLogin: "reviewflow",
      since: new Date("2026-01-01"),
      ids: [1, 2],
      nested: { key: "value" },
    };

    await expect(guarded.queries.queryThing!(params, undefined)).resolves.toBe(
      "query",
    );
    await expect(
      guarded.operations.doThing!({ orgId: 1 }, undefined),
    ).resolves.toBe("done");
    expect(query).toHaveBeenCalledWith(params, undefined);
    expect(operation).toHaveBeenCalledOnce();
  });

  it.each([
    { orgLogin: { $regex: "^ac" } },
    { orgId: { $ne: 0 } },
    { ids: [{ $gt: 0 }] },
    { nested: { deep: { $where: "1" } } },
  ])("refuses %j before the handler runs", async (params) => {
    const { resource, query, operation } = createResource();
    const guarded = withoutQueryOperators(resource);
    const badRequest = expect.objectContaining({ code: "BAD_REQUEST" });

    await expect(
      guarded.queries.queryThing!(params, undefined),
    ).rejects.toEqual(badRequest);
    await expect(
      guarded.operations.doThing!(params, undefined),
    ).rejects.toEqual(badRequest);
    expect(query).not.toHaveBeenCalled();
    expect(operation).not.toHaveBeenCalled();
  });
});
