import { ResourcesServerError } from "liwi-resources-server";
import type { Query, QuerySubscription, SubscribeCallback } from "liwi-store";
import type { AuthenticatedWsUser } from "./getAuthenticatedUser.ts";
import type { MembershipScopes } from "./membershipScopes.ts";

/** criteria no document matches: what a query selects once its scope is lost */
export const matchNothing: any = { _id: { $in: [] } };

/** `undefined`: the user is not (any more) a member, so nothing is in scope */
export const toScopeOrUndefined = async <Scope>(
  resolve: () => Promise<Scope>,
): Promise<Scope | undefined> => {
  try {
    return await resolve();
  } catch (error) {
    if (error instanceof ResourcesServerError && error.code === "FORBIDDEN") {
      return undefined;
    }
    throw error;
  }
};

export interface ScopedQueryOptions<Scope> {
  user: AuthenticatedWsUser;
  scopes: MembershipScopes;
  resolveScope: () => Promise<Scope | undefined>;
  /** `undefined`: a query selecting nothing */
  createQuery: (scope: Scope | undefined) => Query<any, any>;
}

const toSubscription = (
  promise: PromiseLike<unknown>,
  stop: () => void,
): QuerySubscription => ({
  stop,
  cancel: stop,
  then: (onFulfilled, onRejected) =>
    promise.then(() => undefined).then(onFulfilled, onRejected),
});

/**
 * A query whose criteria derive from the user's memberships. A subscription
 * follows them: once they change it swaps its inner subscription for one on the
 * new scope, which sends its whole result as an `initial`. A scope lost leaves a
 * subscription on a query selecting nothing, so the client drops the rows and
 * gets them back with the membership.
 *
 * Every `fetch` and every subscription resolves the scope when it starts, never
 * reusing one resolved earlier: the live updates gate opens a subscription again
 * long after the query was created, when the memberships may have changed with
 * nothing watching them.
 *
 * The swap happens inside the query, so a slot held around it by
 * `withSubscriptionLimits` is neither released nor taken again.
 */
export const createScopedQuery = <Scope>({
  user,
  scopes,
  resolveScope,
  createQuery,
}: ScopedQueryOptions<Scope>): Query<any, any> => {
  const serialize = (scope: Scope | undefined): string =>
    JSON.stringify(scope ?? null);

  const open = (
    callback: SubscribeCallback<any, any>,
    mode: "fetchAndSubscribe" | "subscribe",
  ): QuerySubscription => {
    let inner: QuerySubscription | undefined;
    let scopeKey: string | undefined;
    let latestResolution = 0;
    let isStopped = false;

    const subscribeOnCurrentScope = async (
      resolution: number,
      subscribeMode: "fetchAndSubscribe" | "subscribe",
    ): Promise<void> => {
      const scope = await resolveScope();
      if (isStopped || resolution !== latestResolution) return;

      const nextKey = serialize(scope);
      if (nextKey === scopeKey) return;
      scopeKey = nextKey;
      inner?.stop();
      inner = createQuery(scope)[subscribeMode](callback);
      await inner;
    };

    // watched before the first resolution, so a change during it is not missed
    const unwatch = scopes.watch(user, () => {
      const resolution = ++latestResolution;
      subscribeOnCurrentScope(resolution, "fetchAndSubscribe").catch(
        (error: unknown) => {
          if (isStopped || resolution !== latestResolution) return;
          // the memberships changed and are not known: none is assumed held
          inner?.stop();
          inner = undefined;
          scopeKey = undefined;
          callback(error as Error, []);
        },
      );
    });

    const first = subscribeOnCurrentScope(++latestResolution, mode);

    return toSubscription(first, () => {
      isStopped = true;
      unwatch();
      inner?.stop();
    });
  };

  return {
    // the criteria derive from the scope: no params to change
    changeParams: () => {
      throw new Error("Method not supported.");
    },
    changePartialParams: () => {
      throw new Error("Method not supported.");
    },
    fetch: async (onFulfilled) =>
      createQuery(await resolveScope()).fetch(onFulfilled),
    fetchAndSubscribe: (callback) => open(callback, "fetchAndSubscribe"),
    subscribe: (callback) => open(callback, "subscribe"),
  };
};
