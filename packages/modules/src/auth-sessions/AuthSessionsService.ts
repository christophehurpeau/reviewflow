import type { ServiceQuery } from "liwi-resources-client";

export interface AuthSessionSummary {
  _id: string;
  client: "browser" | "editor";
  userAgent?: string;
  createdAt: Date;
  /** the session this websocket was opened with */
  isCurrent: boolean;
}

export interface AuthSessionIdParams {
  sessionId: string;
}

export interface AuthSessionsService {
  queries: {
    queryMyAuthSessions: ServiceQuery<
      AuthSessionSummary[],
      Record<string, never>
    >;
  };
  operations: {
    /** another session only: the current one ends by signing out */
    revokeAuthSession: (params: AuthSessionIdParams) => Promise<void>;
    revokeOtherAuthSessions: (params: Record<string, never>) => Promise<void>;
  };
}
