/** what the viewer did on a pull request, which a list shows before the server does */
export type PullRequestDoneAction =
  | { kind: "decline" }
  | { kind: "enableAutoMerge" }
  | { kind: "merge" }
  /** `logins`: everyone really asked */
  | { kind: "requestReview"; logins: readonly string[] };

/** One action done; `action` is an object of its own each time, even repeated. */
export interface DoneAction {
  prId: string;
  action: PullRequestDoneAction;
  /**
   * The server showed its effect: what it lists is then shown as it is, even the
   * same pull request back for another reason.
   */
  isOver: boolean;
  /** what the server was asked for and lists the pull request: missing there, it is gone */
  scopes: readonly string[];
}

/** A list fed by the server, and what an action does of one of its rows. */
export interface DoneActionsList<Row> {
  /** undefined while it is not read */
  rows: readonly Row[] | undefined;
  prIdOf: (row: Row) => string | null;
  /**
   * The row once the action is done: null when it leaves the list, and the row
   * itself when it shows the effect already, which is how the server is known
   * to have it. What it changes of a row is the same in every list.
   */
  apply: (row: Row, action: PullRequestDoneAction) => Row | null;
}

interface FollowDoneActionsOptions<Row> {
  /** every list the pull requests can be in */
  lists: readonly DoneActionsList<Row>[];
  /** names what the server was asked for */
  scope: string;
  done: readonly DoneAction[];
}

/** Of two lists following the same action, either one can know it is over. */
const mergeFollowed = (
  doneAction: DoneAction,
  followed: DoneAction | undefined,
): DoneAction => {
  if (followed === undefined) return doneAction;
  const scopes = followed.scopes.filter(
    (scope) => !doneAction.scopes.includes(scope),
  );
  const isOver = doneAction.isOver || followed.isOver;
  return scopes.length === 0 && isOver === doneAction.isOver
    ? doneAction
    : { ...doneAction, isOver, scopes: [...doneAction.scopes, ...scopes] };
};

/** To run on each answer of the server; resolves `done` itself when nothing moved. */
export const followDoneActions = <Row>({
  lists,
  scope,
  done,
}: FollowDoneActionsOptions<Row>): readonly DoneAction[] => {
  const isRead = lists.every(({ rows }) => rows !== undefined);

  const follow = (doneAction: DoneAction): DoneAction => {
    const { prId, action, isOver, scopes } = doneAction;
    if (isOver) return doneAction;
    const effects = lists.flatMap(({ rows = [], prIdOf, apply }) =>
      rows
        .filter((row) => prIdOf(row) === prId)
        .map((row) => apply(row, action) === row),
    );
    if (effects.includes(false)) {
      return scopes.includes(scope)
        ? doneAction
        : { ...doneAction, scopes: [...scopes, scope] };
    }
    const isShown = effects.length > 0 || scopes.includes(scope);
    return isRead && isShown ? { ...doneAction, isOver: true } : doneAction;
  };

  const next = done.map(follow);
  return next.every((doneAction, index) => doneAction === done[index])
    ? done
    : next;
};

const editedRows = new WeakMap<
  object,
  WeakMap<PullRequestDoneAction, object>
>();

/** One object per row and action: a list takes another one for a change. */
const keepEdited = <Row extends object>(
  row: Row,
  action: PullRequestDoneAction,
  edited: Row,
): Row => {
  const byAction =
    editedRows.get(row) ?? new WeakMap<PullRequestDoneAction, object>();
  editedRows.set(row, byAction);
  const kept = byAction.get(action) ?? edited;
  byAction.set(action, kept);
  return kept as Row;
};

/** The rows to show: the server's, with what was done and it does not show yet. */
export const applyDoneActions = <Row extends object>(
  { rows = [], prIdOf, apply }: DoneActionsList<Row>,
  done: readonly DoneAction[],
): Row[] =>
  rows.flatMap((row) => {
    let shown: Row | null = row;
    for (const { prId, action, isOver } of done) {
      if (shown === null) break;
      if (isOver || prId !== prIdOf(row)) continue;
      const edited = apply(shown, action);
      shown =
        edited === null || edited === shown
          ? edited
          : keepEdited(shown, action, edited);
    }
    return shown === null ? [] : [shown];
  });

export interface DoneActionsStore {
  /** `scope`: the one of the list it was done from */
  record: (prId: string, action: PullRequestDoneAction, scope: string) => void;
  /** keeps what `followDoneActions` found, for the lists mounted later */
  follow: (followed: readonly DoneAction[]) => void;
  /** the same array until one is recorded, moves or expires */
  get: () => readonly DoneAction[];
  subscribe: (listener: () => void) => () => void;
}

/**
 * Holds what was just done, for a while: without news from the server, the
 * lists then show what it has.
 */
export const createDoneActionsStore = ({
  lifetimeMs = 30_000,
} = {}): DoneActionsStore => {
  const listeners = new Set<() => void>();
  let done: readonly DoneAction[] = [];
  const set = (next: readonly DoneAction[]): void => {
    done = next;
    for (const listener of listeners) listener();
  };

  return {
    record: (prId, action, scope) => {
      set([...done, { prId, action, isOver: false, scopes: [scope] }]);
      setTimeout(() => {
        set(done.filter((other) => other.action !== action));
      }, lifetimeMs);
    },
    follow: (followed) => {
      if (followed === done) return;
      const byAction = new Map(followed.map((item) => [item.action, item]));
      const next = done.map((item) =>
        mergeFollowed(item, byAction.get(item.action)),
      );
      if (next.some((item, index) => item !== done[index])) set(next);
    },
    get: () => done,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};
