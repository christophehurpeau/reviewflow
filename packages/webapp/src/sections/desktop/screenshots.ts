/** Files of `public/app-screenshots`, written by `scripts/app-screenshots/capture.ts`. */
export interface Screenshot {
  name: string;
  alt: string;
  /** css pixels: the files hold twice as many */
  width: number;
  height: number;
}

export const reviewScreenshot: Screenshot = {
  name: "review",
  alt: "A pull request open in the app: its title, tabs for the review, the conversation, the commits and the checks, a Squash and merge button, then its files in reading order beside a split diff.",
  width: 1360,
  height: 1020,
};

export const readingOrderScreenshot: Screenshot = {
  name: "reading-order",
  alt: "The reading order of four files: totals.ts, marked as the entry point, its test below it, then the file it imports. Beside it, the diff of totals.ts with a review thread on a line.",
  width: 1360,
  height: 672,
};

export const repositoryScreenshot: Screenshot = {
  name: "repository",
  alt: "A repository in the app: three worktrees, two of them on a pull request, a branch with commits to push, and two finished branches.",
  width: 320,
  height: 680,
};

export const boardScreenshot: Screenshot = {
  name: "board",
  alt: "The list of pull requests in the app, grouped in requested reviews, ready to merge, changes requested, then your own in progress.",
  width: 1000,
  height: 940,
};

export const screenshotPath = (
  { name }: Screenshot,
  mode: "dark" | "light",
): string => `/app-screenshots/${name}-${mode}.webp`;
