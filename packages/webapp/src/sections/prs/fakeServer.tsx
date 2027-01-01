import type {
  PrsService,
  PullRequestsService,
  SessionUser,
} from "@reviewflow/modules";
import type { ConnectionStates, TransportClient } from "liwi-resources-client";
import type { ReactNode } from "react";
import { useState } from "react";
import { TransportClientProvider } from "react-liwi";
import { AuthenticatedUserProvider } from "#/services/AuthenticatedUserProvider.tsx";
import { ReviewflowServicesProvider } from "#/services/ReviewflowServicesProvider.tsx";

export interface FakeServer {
  createClient: () => TransportClient;
  setConnectionState: (state: ConnectionStates) => void;
}

interface FakeOperations {
  prs?: Partial<PrsService["operations"]>;
  pullRequests?: Partial<PullRequestsService["operations"]>;
}

interface FakeRows {
  rows: readonly object[];
  total?: number;
}

/** by `service.query`: what it lists for these params, asked once per params */
export type FakeQueries = Record<
  string,
  // the params of any service
  (params: any) => FakeRows | Promise<FakeRows>
>;

/** Answers the operations of a story, behind the app's own providers. */
export const createFakeServer = (
  user: SessionUser,
  services: FakeOperations,
  queries: FakeQueries = {},
): FakeServer => {
  const listeners = new Set<(state: ConnectionStates) => void>();
  const handlers = new Map<string, (params: never) => Promise<unknown>>([
    ["users.getAuthenticatedUser", () => Promise.resolve(user)],
    ...Object.entries(services).flatMap(([service, operations]) =>
      Object.entries(operations).map(
        ([name, operation]) =>
          [
            `${service}.${name}`,
            operation as (params: never) => Promise<unknown>,
          ] as const,
      ),
    ),
  ]);
  const setConnectionState = (state: ConnectionStates): void => {
    for (const listener of listeners) listener(state);
  };

  return {
    setConnectionState,
    createClient: () => ({
      connect: () => {
        setConnectionState("connected");
      },
      close: () => {},
      listenStateChange: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
        };
      },
      send: (_type, message) => {
        const { resourceName, operationKey, params } = message as {
          resourceName: string;
          operationKey: string;
          params: never;
        };
        const name = `${resourceName}.${operationKey}`;
        const handler = handlers.get(name);
        if (!handler) return Promise.reject(new Error(`Unexpected ${name}`));
        return handler(params) as Promise<never>;
      },
      subscribe: (_type, message, callback) => {
        const { resourceName, key, params } = message as unknown as {
          resourceName: string;
          key: string;
          params: unknown;
        };
        let isStopped = false;
        const answer = async (): Promise<void> => {
          const query = queries[`${resourceName}.${key}`];
          if (!query) throw new Error(`Unexpected ${resourceName}.${key}`);
          // never in the same turn, as over a network
          await new Promise((resolve) => {
            setTimeout(resolve, 10);
          });
          const { rows, total = rows.length } = await query(params);
          if (isStopped) return;
          callback(null, [
            {
              type: "initial",
              initial: rows,
              meta: { total },
              queryInfo: { keyPath: "_id" },
            },
          ] as never);
        };
        const subscribed = answer();
        const stop = (): void => {
          isStopped = true;
        };
        return {
          stop,
          cancel: stop,
          then: (onFulfilled, onRejected) =>
            (subscribed as Promise<never>).then(onFulfilled, onRejected),
        };
      },
    }),
  };
};

interface FakeServerProviderProps {
  /** called once */
  createServer: () => FakeServer;
  children: ReactNode;
}

export function FakeServerProvider({
  createServer,
  children,
}: FakeServerProviderProps): ReactNode {
  // oxlint-disable-next-line react/hook-use-state -- created once, never replaced
  const [server] = useState(createServer);

  return (
    <TransportClientProvider createFn={server.createClient}>
      <ReviewflowServicesProvider>
        <AuthenticatedUserProvider>{children}</AuthenticatedUserProvider>
      </ReviewflowServicesProvider>
    </TransportClientProvider>
  );
}
