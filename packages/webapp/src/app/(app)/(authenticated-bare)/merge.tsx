import { Redirect, useLocalSearchParams } from "expo-router";
import type { ReactNode } from "react";
import { LinkedPullRequestScreen } from "#/sections/prs/LinkedPullRequestScreen.tsx";
import { useLinkedPullRequest } from "#/sections/prs/useLinkedPullRequest.ts";
import { pullRequestToMergeHref } from "#/sections/pull-request/mergeAsked.ts";

/**
 * Where the "Merge" link of an approval's slack message lands: the pull request,
 * its diff under a bar confirming the merge. Only the link names it by id.
 */
export default function MergePage(): ReactNode {
  const { prId } = useLocalSearchParams<{ prId?: string }>();
  const { target } = useLinkedPullRequest(prId);

  return target.status === "loaded" ? (
    <Redirect href={pullRequestToMergeHref(target.pr)} />
  ) : (
    <LinkedPullRequestScreen target={target}>
      {() => null}
    </LinkedPullRequestScreen>
  );
}
