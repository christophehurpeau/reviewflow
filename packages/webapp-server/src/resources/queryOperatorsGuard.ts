import type { ServiceResource } from "liwi-resources-server";
import { ResourcesServerError } from "liwi-resources-server";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import { guardResource } from "./guardResource.ts";

const hasQueryOperator = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.some(hasQueryOperator);
  if (value === null || typeof value !== "object") return false;
  return Object.entries(value).some(
    ([key, nested]) => key.startsWith("$") || hasQueryOperator(nested),
  );
};

/**
 * Params arrive as decoded json and are typed only by the client: an id sent
 * as `{ "$ne": 0 }` would reach mongo as an operator, matching a document the
 * membership check never saw. No param of the webapp carries a `$` key.
 */
export const withoutQueryOperators = <
  Resource extends ServiceResource<any, AuthenticatedWsUser>,
>(
  resource: Resource,
): Resource =>
  guardResource(resource, (params) => {
    if (hasQueryOperator(params)) {
      throw new ResourcesServerError("BAD_REQUEST", "Invalid params");
    }
  });
