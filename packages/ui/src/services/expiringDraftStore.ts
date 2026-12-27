import type { DraftStore } from "./PullRequestDraftsProvider.tsx";

/** The part of the web `Storage` the store needs, so a test can pass a map. */
export interface DraftStorage {
  readonly length: number;
  key: (index: number) => string | null;
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

interface StoredDraft {
  savedAt: number;
  value: unknown;
}

const prefix = "reviewflow:draft:";
const dayMs = 24 * 60 * 60 * 1000;

const parse = (raw: string | null): StoredDraft | null => {
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" &&
      parsed !== null &&
      typeof (parsed as StoredDraft).savedAt === "number"
      ? (parsed as StoredDraft)
      : null;
  } catch {
    return null;
  }
};

const listDraftKeys = (storage: DraftStorage): string[] =>
  Array.from({ length: storage.length }, (_, index) =>
    storage.key(index),
  ).filter((key) => key?.startsWith(prefix) === true) as string[];

/** once signed out: nobody is left to restore them for */
export const clearDrafts = (storage: DraftStorage): void => {
  try {
    listDraftKeys(storage).forEach((key) => {
      storage.removeItem(key);
    });
  } catch {
    // blocked site data: nothing was kept either
  }
};

export interface ExpiringDraftStoreOptions {
  storage: DraftStorage;
  retentionDays: number;
  /**
   * The account writing, on a site several sign in to: the drafts of any other
   * are removed, so they are neither restored nor left to read.
   */
  owner?: string;
  now?: () => number;
}

/**
 * A {@link DraftStore} over a synchronous key-value storage, each draft
 * dropped `retentionDays` after its last write. Expired drafts are swept when
 * the store is created, so a pull request never opened again does not keep
 * its drafts forever. Every access is guarded: storage that throws (full,
 * blocked site data) loses the draft, never the editor.
 */
export const createExpiringDraftStore = ({
  storage,
  retentionDays,
  owner,
  now = Date.now,
}: ExpiringDraftStoreOptions): DraftStore => {
  const isExpired = (draft: StoredDraft): boolean =>
    now() - draft.savedAt > retentionDays * dayMs;

  const ownPrefix = owner === undefined ? prefix : `${prefix}${owner}:`;

  try {
    for (const key of listDraftKeys(storage)) {
      const draft = parse(storage.getItem(key));
      if (!key.startsWith(ownPrefix) || draft === null || isExpired(draft)) {
        storage.removeItem(key);
      }
    }
  } catch {
    // nothing swept: each read still drops what expired
  }

  const remove = (key: string): void => {
    try {
      storage.removeItem(`${ownPrefix}${key}`);
    } catch {
      // already unreadable
    }
  };

  return {
    retentionDays,
    read: (key) => {
      try {
        const draft = parse(storage.getItem(`${ownPrefix}${key}`));
        if (draft === null) return undefined;
        if (isExpired(draft)) {
          remove(key);
          return undefined;
        }
        return draft.value;
      } catch {
        return undefined;
      }
    },
    write: (key, value) => {
      try {
        storage.setItem(
          `${ownPrefix}${key}`,
          JSON.stringify({ savedAt: now(), value } satisfies StoredDraft),
        );
      } catch {
        // the draft lives as long as the screen
      }
    },
    remove,
  };
};
