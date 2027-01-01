/* eslint-disable import-x/no-relative-packages -- the stories are no export of the package */
import type {
  DiffImpactsResponse,
  DiffReadingOrderResponse,
  PullRequestChecksResponse,
  PullRequestDetailResponse,
  PullRequestDiffResponse,
  PullRequestFilesResponse,
  PullRequestTimelineResponse,
  ReviewflowPrDetail,
} from "@reviewflow/sdk";
import * as stories from "../../../ui/src/stories/fixtures.ts";

/**
 * The pull request of the desktop page's screenshots: what it shows of the
 * stories' one is redefined here, the rest is theirs.
 */
export {
  ada,
  baseSha,
  candidates,
  commitDiffs,
  commits,
  grace,
  headSha,
  linus,
  number,
  questions,
  readingOrderDiff,
  summary,
} from "../../../ui/src/stories/fixtures.ts";

const cartPage = "apps/web/src/cart-page.tsx";
const totals = "packages/cart/src/totals.ts";
const totalsTest = "packages/cart/src/totals.test.ts";
const totalsCache = "packages/cart/src/totals-cache.ts";

export const ownerRepo = "reviewflow/storefront";
export const ref = { ownerRepo, number: stories.number };

export const detail: PullRequestDetailResponse = {
  ...stories.detail,
  pullRequest: {
    ...stories.detail.pullRequest,
    ownerRepo,
    url: `https://github.com/${ownerRepo}/pull/${String(stories.number)}`,
    title: "Cache the cart totals per session",
    body: "The totals were computed on every render of the cart. They are now kept per session and cart version.",
    additions: 37,
    deletions: 2,
    changedFiles: 4,
    reactions: [],
    requestedReviewers: [{ kind: "user", ...stories.grace }],
    reviews: [
      {
        author: "linus",
        state: "commented",
        submittedAt: "2026-11-05T09:05:00.000Z",
      },
    ],
  },
};

const passedCheck = (
  name: string,
): PullRequestChecksResponse["checks"][number] => ({
  name,
  outcome: "passed",
  running: false,
  description: null,
  url: null,
});

const passedChecks = ["build", "e2e / checkout", "lint", "unit"];

export const checks: PullRequestChecksResponse = {
  ...stories.checks,
  checksTotal: passedChecks.length,
  checks: passedChecks.map(passedCheck),
};

export const reviewflowPr: ReviewflowPrDetail = {
  ...stories.reviewflowPr,
  ownerRepo,
  title: detail.pullRequest.title,
  url: detail.pullRequest.url,
  headRef: detail.pullRequest.headRef,
  checks: {
    conclusion: "passed",
    passed: passedChecks.length,
    failed: 0,
    pending: 0,
    running: 0,
    failedNames: [],
    failedChecksAndStatuses: [],
    checkRuns: [],
    statuses: [],
  },
};

const isThread = (
  entry: PullRequestTimelineResponse["timeline"][number],
): entry is Extract<typeof entry, { kind: "thread" }> =>
  entry.kind === "thread";

const thread = stories.timeline.timeline.find(isThread);
const [question, answer] = thread?.comments ?? [];
if (!thread || !question || !answer) {
  throw new Error("The stories' pull request has no thread to show");
}

export const timeline: PullRequestTimelineResponse = {
  ...stories.timeline,
  timeline: [
    ...stories.timeline.timeline.filter(({ kind }) => kind === "event"),
    {
      ...thread,
      path: totals,
      line: 16,
      originalLine: 16,
      comments: [
        {
          ...question,
          author: stories.linus,
          body: "Does the version change when only the country does? The tax depends on it.",
          lastEditedAt: null,
          viewerCanUpdate: false,
        },
        {
          ...answer,
          author: stories.ada,
          body: "Yes, every write to the cart bumps it.",
        },
      ],
    },
  ],
};

export const files: PullRequestFilesResponse = {
  ...stories.files,
  files: [
    {
      path: cartPage,
      additions: 2,
      deletions: 2,
      change: "modified",
      viewed: "unviewed",
    },
    {
      path: totals,
      additions: 10,
      deletions: 0,
      change: "modified",
      viewed: "unviewed",
    },
    {
      path: totalsTest,
      additions: 13,
      deletions: 0,
      change: "added",
      viewed: "unviewed",
    },
    {
      path: totalsCache,
      additions: 12,
      deletions: 0,
      change: "added",
      viewed: "unviewed",
    },
  ],
};

/** `git diff` of the example's two commits. */
export const patch = `diff --git a/apps/web/src/cart-page.tsx b/apps/web/src/cart-page.tsx
index f134ce4..bd31801 100644
--- a/apps/web/src/cart-page.tsx
+++ b/apps/web/src/cart-page.tsx
@@ -1,4 +1,4 @@
-import { totalsOf } from "@storefront/cart";
+import { cachedTotalsOf } from "@storefront/cart";
 import { CartLines } from "./cart-lines.tsx";
 import type { Session } from "./session.ts";
 
@@ -7,7 +7,7 @@ interface CartPageProps {
 }
 
 export function CartPage({ session }: CartPageProps) {
-  const totals = totalsOf(session.cart);
+  const totals = cachedTotalsOf(session.id, session.cart);
 
   return (
     <main>
diff --git a/packages/cart/src/totals-cache.ts b/packages/cart/src/totals-cache.ts
new file mode 100644
index 0000000..f6377b1
--- /dev/null
+++ b/packages/cart/src/totals-cache.ts
@@ -0,0 +1,12 @@
+import type { Totals } from "./cart.ts";
+
+const maxEntries = 10_000;
+const entries = new Map<string, Totals>();
+
+export const totalsCache = {
+  get: (key: string): Totals | undefined => entries.get(key),
+  set: (key: string, totals: Totals): void => {
+    if (entries.size >= maxEntries) entries.clear();
+    entries.set(key, totals);
+  },
+};
diff --git a/packages/cart/src/totals.test.ts b/packages/cart/src/totals.test.ts
new file mode 100644
index 0000000..670e327
--- /dev/null
+++ b/packages/cart/src/totals.test.ts
@@ -0,0 +1,13 @@
+import { expect, test } from "vitest";
+import { cachedTotalsOf } from "./totals.ts";
+
+test("computes the totals once per cart version", () => {
+  const first = cachedTotalsOf("session", cart);
+  expect(cachedTotalsOf("session", cart)).toBe(first);
+});
+
+test("computes them again after an edit", () => {
+  const first = cachedTotalsOf("session", cart);
+  const edited = { ...cart, version: cart.version + 1 };
+  expect(cachedTotalsOf("session", edited)).not.toBe(first);
+});
diff --git a/packages/cart/src/totals.ts b/packages/cart/src/totals.ts
index b294141..ea4137b 100644
--- a/packages/cart/src/totals.ts
+++ b/packages/cart/src/totals.ts
@@ -1,5 +1,6 @@
 import type { Cart, Totals } from "./cart.ts";
 import { taxOf } from "./tax.ts";
+import { totalsCache } from "./totals-cache.ts";
 
 export const totalsOf = (cart: Cart): Totals => {
   const subtotal = cart.lines.reduce(
@@ -9,3 +10,12 @@ export const totalsOf = (cart: Cart): Totals => {
   const tax = taxOf(subtotal, cart.country);
   return { subtotal, tax, total: subtotal + tax };
 };
+
+export const cachedTotalsOf = (sessionId: string, cart: Cart): Totals => {
+  const key = \`\${sessionId}:\${cart.version}\`;
+  const cached = totalsCache.get(key);
+  if (cached) return cached;
+  const totals = totalsOf(cart);
+  totalsCache.set(key, totals);
+  return totals;
+};
`;

export const diff: PullRequestDiffResponse = {
  ...stories.diff,
  patch,
  omitted: [],
  groups: [
    { name: "apps/web", paths: [cartPage] },
    { name: "packages/cart", paths: [totalsCache, totalsTest, totals] },
  ],
};

/** As `readReadingOrder` answers it: the package depending on the other first. */
export const readingOrder: DiffReadingOrderResponse = {
  groups: [
    {
      name: "apps/web",
      files: [{ path: cartPage, entry: false, root: true, attached: [] }],
    },
    {
      name: "packages/cart",
      files: [
        { path: totals, entry: true, root: true, attached: [totalsTest] },
        { path: totalsCache, entry: false, root: false, attached: [] },
      ],
    },
  ],
};

/** No export used outside the diff is touched: `cachedTotalsOf` is new. */
export const impacts: DiffImpactsResponse = {
  tooLarge: false,
  files: [],
  notAnalyzed: [],
  unresolvedIn: [],
};
