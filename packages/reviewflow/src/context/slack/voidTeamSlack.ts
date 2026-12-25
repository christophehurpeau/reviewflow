import type { TeamSlack } from "./TeamSlack";

export const voidTeamSlack = (): TeamSlack => ({
  mention: (): string => "",
  postMessage: (): Promise<null> => Promise.resolve(null),
  postChannelMessage: (): Promise<null> => Promise.resolve(null),
  updateMessage: (): Promise<null> => Promise.resolve(null),
  deleteMessage: (): Promise<undefined> => Promise.resolve(undefined),
  addReaction: (): Promise<undefined> => Promise.resolve(undefined),
  updateHome: (): void => undefined,
  updateSlackMember: (): Promise<undefined> => Promise.resolve(undefined),
  pruneRemovedMembers: (): Promise<void> => Promise.resolve(),
  shouldShowLoginMessage: (): boolean => false,
});
