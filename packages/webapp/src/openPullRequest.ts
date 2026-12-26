export const openPullRequest = (url: string): void => {
  globalThis.open(url, "_blank", "noopener");
};
