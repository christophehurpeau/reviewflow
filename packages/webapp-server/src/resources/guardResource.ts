import type { ServiceResource } from "liwi-resources-server";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";

type Handler = (
  params: unknown,
  loggedInUser: AuthenticatedWsUser | undefined,
) => unknown;

export type ResourceGuard = (
  params: unknown,
  loggedInUser: AuthenticatedWsUser | undefined,
) => Promise<void> | void;

const guardHandlers = (
  handlers: Record<string, Handler>,
  guard: ResourceGuard,
): Record<string, Handler> =>
  Object.fromEntries(
    Object.entries(handlers).map(([key, handler]) => [
      key,
      async (params: unknown, loggedInUser?: AuthenticatedWsUser) => {
        await guard(params, loggedInUser);
        return handler(params, loggedInUser);
      },
    ]),
  );

/** runs `guard` before every query and operation of the resource */
export const guardResource = <
  Resource extends ServiceResource<any, AuthenticatedWsUser>,
>(
  resource: Resource,
  guard: ResourceGuard,
): Resource => ({
  ...resource,
  queries: guardHandlers(resource.queries, guard),
  operations: guardHandlers(resource.operations, guard),
});
