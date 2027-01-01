import type { PrHeading } from "@reviewflow/modules";
import { pullRequestHref } from "./pullRequestHref.ts";

/** Where a slack `Merge` link ends: the review tab, asked to confirm. */
export const pullRequestToMergeHref = (
  pr: Pick<PrHeading, "number" | "orgLogin" | "repoName">,
) => pullRequestHref(pr, { tab: "review", merge: true });

/** What the page's url asks, and its removal once dismissed or merged. */
export const mergeConfirmationOf = (
  merge: string | undefined,
  setParams: (params: { merge: undefined }) => void,
): { onClose: () => void } | undefined =>
  merge === "1"
    ? {
        onClose: () => {
          setParams({ merge: undefined });
        },
      }
    : undefined;
