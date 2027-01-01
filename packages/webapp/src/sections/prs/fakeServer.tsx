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

/** Answers the operations of a story, behind the app's own providers. */
export const createFakeServer = (
  user: SessionUser,
  services: FakeOperations,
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
      subscribe: () => {
        throw new Error("The fake server has no query");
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
