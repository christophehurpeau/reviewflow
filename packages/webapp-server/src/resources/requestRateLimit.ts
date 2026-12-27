import { ResourcesServerError } from "liwi-resources-server";
import type { ServiceResource } from "liwi-resources-server";
import type { RateLimiter } from "../api/rateLimiter.ts";
import { createRateLimiter } from "../api/rateLimiter.ts";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { guardResource } from "./guardResource.ts";

/** a board tab opens 9 queries, all sent again when its socket reconnects */
export const createRequestRateLimiter = (): RateLimiter =>
  createRateLimiter({ capacity: 300, refillPerSecond: 10 });

/** the queries and operations of a user, all their sockets together */
export const withRequestRateLimit = <
  Resource extends ServiceResource<any, AuthenticatedWsUser>,
>(
  resource: Resource,
  limiter: RateLimiter,
): Resource =>
  guardResource(resource, (params, loggedInUser) => {
    if (!loggedInUser) return;
    const waitSeconds = limiter.consume(String(loggedInUser.id));
    if (waitSeconds !== undefined) {
      throw new ResourcesServerError(
        "TOO_MANY_REQUESTS",
        `Too many requests, try again in ${waitSeconds} seconds`,
      );
    }
  });
