interface KeyState {
  running: number;
  waiting: (() => void)[];
}

export type KeyedQueue = <Result>(
  key: number | string,
  task: () => Promise<Result>,
) => Promise<Result>;

/**
 * At most `maxParallel` tasks of a key run at once, the others wait for their
 * turn. In memory: the webapp server runs as one process.
 */
export const createKeyedQueue = (maxParallel: number): KeyedQueue => {
  const states = new Map<number | string, KeyState>();

  const takeTurn = async (
    key: number | string,
    state: KeyState,
  ): Promise<void> => {
    if (state.running < maxParallel) {
      state.running++;
      return;
    }
    // the task that ends hands its place over
    await new Promise<void>((resolve) => {
      state.waiting.push(resolve);
    });
  };

  const release = (key: number | string, state: KeyState): void => {
    const next = state.waiting.shift();
    if (next) {
      next();
      return;
    }
    state.running--;
    if (state.running === 0) states.delete(key);
  };

  return async (key, task) => {
    const state = states.get(key) ?? { running: 0, waiting: [] };
    states.set(key, state);
    await takeTurn(key, state);
    try {
      return await task();
    } finally {
      release(key, state);
    }
  };
};
