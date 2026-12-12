import type { AuthSession, MongoStores } from "@reviewflow/core";

export interface FakeAuthSessions {
  /** only `authSessions` is backed: merge it into a test's own fake stores */
  mongoStores: Pick<MongoStores, "authSessions">;
  sessions: Map<string, AuthSession>;
}

const matches = (
  session: AuthSession | undefined,
  criteria?: Partial<AuthSession>,
): session is AuthSession =>
  !!session &&
  Object.entries(criteria ?? {}).every(
    ([key, value]) => session[key as keyof AuthSession] === value,
  );

/** the few calls `authCookie.ts` makes on `authSessions`, kept in memory */
export const createFakeAuthSessions = (): FakeAuthSessions => {
  const sessions = new Map<string, AuthSession>();
  let nextId = 1;

  const authSessions = {
    insertOne: (object: Omit<AuthSession, "_id" | "created" | "updated">) => {
      const now = new Date();
      const session: AuthSession = {
        ...object,
        _id: `session-${nextId++}`,
        created: now,
        updated: now,
      };
      sessions.set(session._id, session);
      return Promise.resolve(session);
    },
    findByKey: (key: string, criteria?: Partial<AuthSession>) => {
      const session = sessions.get(key);
      return Promise.resolve(matches(session, criteria) ? session : undefined);
    },
    deleteByKey: (key: string, criteria?: Partial<AuthSession>) => {
      if (matches(sessions.get(key), criteria)) sessions.delete(key);
      return Promise.resolve();
    },
    partialUpdateByKey: (
      key: string,
      update: { $set: Partial<AuthSession> },
    ) => {
      const session = sessions.get(key);
      if (session) sessions.set(key, { ...session, ...update.$set });
      return Promise.resolve(sessions.get(key));
    },
  };

  return {
    mongoStores: { authSessions } as unknown as Pick<
      MongoStores,
      "authSessions"
    >,
    sessions,
  };
};
