import type {
  PullRequestCandidatesResponse,
  PullRequestChecksResponse,
  PullRequestDetail,
  PullRequestDetailResponse,
  PullRequestImageProxies,
  PullRequestSummary,
} from "@reviewflow/sdk";
import {
  checksConclusionOnHead,
  pluralOf,
  reviewflowPrStatus,
} from "@reviewflow/sdk";
import { Box, Text, View, WarningMessage } from "alouette";
import type { ReactNode } from "react";
import type { PullRequestReadState } from "../dataSource.ts";
import { emojify } from "../services/emojify.ts";
import { formatDataAge } from "../services/formatDataAge.ts";
import { GithubImagesContext } from "../services/githubImages.tsx";
import { LabelPill } from "./label-pill.tsx";
import { MarkdownText } from "./markdown-text.tsx";
import { PullRequestReadyForReview } from "./pull-request-actions-draft.tsx";
import {
  PullRequestMergeButton,
  PullRequestMergeStatus,
} from "./pull-request-actions-merge.tsx";
import type { PullRequestActionProps } from "./pull-request-actions-review.tsx";
import { PullRequestChecksSummary } from "./pull-request-checks.tsx";
import { ReadOnlySection } from "./pull-request-read-only-section.tsx";
import { RepoName } from "./pull-request-repo-name.tsx";
import { Reviewers } from "./pull-request-reviewers.tsx";
import { ChangeSize, MergeLine } from "./pull-request-status-line.tsx";

export interface PullRequestSideCardProps extends PullRequestActionProps {
  /**
   * The `checks` part as read. A `PullRequestReadState` from the data source's
   * `usePart` fits as is; only `value` (null until the first answer) and
   * `error` (why the last read failed) are used.
   */
  checks: Pick<
    PullRequestReadState<PullRequestChecksResponse>,
    "error" | "value"
  >;
  /**
   * reviewflow's copy, where the review status comes from, as in the screen's
   * header. Absent or null: an open pull request shows no review status.
   */
  summary?: PullRequestSummary | null;
  /**
   * What the reviewer editor offers. Absent or null: the reviewers are listed
   * and re-requested, but none can be asked anew.
   */
  candidates?: PullRequestCandidatesResponse | null;
}

const noImages: PullRequestImageProxies = {};

interface PullRequestProps {
  pullRequest: PullRequestDetail;
}

/** Sized for a column: the screen's title is a size up, its number two. */
function Title({ pullRequest }: PullRequestProps): ReactNode {
  return (
    <View className="gap-xxs">
      <RepoName ownerRepo={pullRequest.ownerRepo} />
      <Text className="font-heading-bold text-lg">
        <Text className="font-heading text-lg text-muted">
          {`#${String(pullRequest.number)} `}
        </Text>
        {emojify(pullRequest.title)}
      </Text>
    </View>
  );
}

/** How big the change is and how fresh: what decides whether to read it now. */
function SizeLine({ pullRequest }: PullRequestProps): ReactNode {
  return (
    <View className="flex-row flex-wrap items-center gap-xs">
      <ChangeSize
        additions={pullRequest.additions}
        deletions={pullRequest.deletions}
      />
      <Text className="text-xs text-muted">
        {[
          pluralOf(pullRequest.changedFiles, "file"),
          pluralOf(pullRequest.commitsTotal, "commit"),
          `updated ${formatDataAge(pullRequest.updatedAt)}`,
        ].join(" · ")}
      </Text>
    </View>
  );
}

function Labels({ pullRequest }: PullRequestProps): ReactNode {
  if (pullRequest.labels.length === 0) return null;
  return (
    <View className="flex-row flex-wrap gap-xxs">
      {pullRequest.labels.map((label) => (
        <LabelPill key={label.name} label={label} />
      ))}
    </View>
  );
}

/** Last: as long as it is, it pushes nothing the operator acts on out of sight. */
function Description({
  detail,
}: {
  detail: PullRequestDetailResponse;
}): ReactNode {
  const { body } = detail.pullRequest;
  if (body.trim() === "") return null;
  return (
    <ReadOnlySection title="Description">
      <Box className="surface min-w-0 p-m">
        <GithubImagesContext value={detail.images ?? noImages}>
          <MarkdownText github text={body} />
        </GithubImagesContext>
      </Box>
    </ReadOnlySection>
  );
}

/**
 * One pull request at a glance, for a host's side column rather than a page:
 * its repository and title, its status and branches, how big it is and its
 * labels; the move it waits on (ready for review on a draft, merge and update
 * branch when open), the checks still failing or running, the reviewers with
 * request and re-request, then the description. The pieces are the
 * screen's own, so it reads and behaves as the screen does.
 *
 * Built from props alone: no `PullRequestScreen` around it, and no provider of
 * this package. `PullRequestSlotsProvider` and `RepoLinkContext` are read when
 * present (the status badge's accent, the repository's link). Every press is
 * one `PullRequestEdit` through `onEdit`, which writes it and reads the pull
 * request again before resolving, the contract of the screen's own action
 * buttons; a rejection is shown beside the press that caused it.
 *
 * A fluid column, from a narrow side panel to half a wide frame: it draws no
 * surface of its own (the description sits on one, as the screen's comments
 * do) and scrolls nothing, the host's container is its ground and owns the
 * scrolling.
 */
export function PullRequestSideCard({
  detail,
  checks,
  summary = null,
  candidates = null,
  onEdit,
}: PullRequestSideCardProps): ReactNode {
  const { pullRequest, errors } = detail;
  return (
    <View className="min-w-0 gap-xl">
      {[...new Set([...errors, ...(candidates?.errors ?? [])])].map((error) => (
        <WarningMessage key={error}>{error}</WarningMessage>
      ))}
      <View className="gap-sm">
        <Title pullRequest={pullRequest} />
        <MergeLine
          status={reviewflowPrStatus({
            state: pullRequest.state,
            reviewState: summary?.reviewState ?? null,
            checksConclusion: checksConclusionOnHead(
              summary,
              pullRequest.headSha,
            ),
          })}
          author={pullRequest.author?.login ?? null}
          baseRef={pullRequest.baseRef}
          headRef={pullRequest.headRef}
        />
        <SizeLine pullRequest={pullRequest} />
        <Labels pullRequest={pullRequest} />
      </View>
      <PullRequestReadyForReview detail={detail} onEdit={onEdit} />
      {pullRequest.state === "open" ? (
        <View className="items-start gap-xs">
          <PullRequestMergeButton detail={detail} onEdit={onEdit} />
          <PullRequestMergeStatus detail={detail} onEdit={onEdit} />
        </View>
      ) : null}
      <ReadOnlySection title="Checks">
        <PullRequestChecksSummary checks={checks} />
      </ReadOnlySection>
      <Reviewers detail={detail} candidates={candidates} onEdit={onEdit} />
      <Description detail={detail} />
    </View>
  );
}
