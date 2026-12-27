import { describe, expect, it, vi } from "vitest";
import { createRateLimiter } from "../api/rateLimiter.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { withRequestRateLimit } from "./requestRateLimit.ts";

const userWith = (id: number) => ({ id }) as unknown as AuthenticatedWsUser;

describe("withRequestRateLimit", () => {
  it("counts the queries and operations of a user together", async () => {
    const query = vi.fn();
    const operation = vi.fn();
    const limiter = createRateLimiter({
      capacity: 2,
      refillPerSecond: 1,
      now: () => 0,
    });
    const resource: any = {
      queries: { read: query },
      operations: { write: operation },
    };
    const { queries, operations } = withRequestRateLimit(resource, limiter);

    await queries.read({}, userWith(1));
    await operations.write({}, userWith(1));
    await expect(queries.read({}, userWith(1))).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    await queries.read({}, userWith(2));

    expect(query).toHaveBeenCalledTimes(2);
    expect(operation).toHaveBeenCalledOnce();
  });
});
