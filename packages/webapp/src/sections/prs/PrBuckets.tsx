import type {
  MyPrsList,
  PrBucket,
  PrFilters,
  PrSummary,
} from "@reviewflow/modules";
import { prBucketGroupTitles, prBucketsInOrder } from "@reviewflow/modules";
import { useHeldList } from "alouette";
import { BarricadeRegularIcon } from "alouette-icons/phosphor-icons/Barricade";
import { CheckCircleRegularIcon } from "alouette-icons/phosphor-icons/CheckCircle";
import { ClockRegularIcon } from "alouette-icons/phosphor-icons/Clock";
import { EyeRegularIcon } from "alouette-icons/phosphor-icons/Eye";
import { EyeglassesRegularIcon } from "alouette-icons/phosphor-icons/Eyeglasses";
import { WarningRegularIcon } from "alouette-icons/phosphor-icons/Warning";
import { XCircleRegularIcon } from "alouette-icons/phosphor-icons/XCircle";
import type { ReactNode } from "react";
import { Columns } from "#/components/columns.tsx";
import { EnableAutoMergeButton } from "#/components/enable-auto-merge-button.tsx";
import { StartReviewButton } from "#/components/start-review-button.tsx";
import { PrBucketSection } from "./PrBucketSection.tsx";
import { PrGroupSection } from "./PrGroupSection.tsx";
import type {
  PrBucketEntry,
  PrBucketResource,
  PrBucketRow,
} from "./prBucketRows.ts";
import {
  isBucketSectionShown,
  prBucketRowKey,
  selectPrBucketRows,
} from "./prBucketRows.ts";

const bucketOfRow = ({ bucket }: PrBucketRow): string => bucket;

interface PrBucketsProps {
  prsByBucket: Record<PrBucket, PrBucketResource>;
  /** the account filter is still unresolved, so no bucket has been queried yet */
  pending: boolean;
  filters: PrFilters;
  currentUserLogin: string | undefined;
  onSelectPr: (pr: PrSummary, bucket: MyPrsList) => void;
  /** must reject on failure: the row's button renders the message itself */
  onStartReview: (pr: PrSummary, bucket: MyPrsList) => Promise<void>;
  /** must reject on failure: the row's button renders the message itself */
  onEnableAutoMerge: (
    pr: PrSummary,
    options: { withSkipCi: boolean },
  ) => Promise<void>;
}

/**
 * The open pull requests under their two groups, held as one list: a pull
 * request changing bucket crosses a column, which is where a row slides under
 * a press. Holds only inside a `ListHoldScope`.
 *
 * Give it a `key` that changes when a bucket is read for the first time: those
 * rows take the place of a skeleton, so they are the list's first apply, shown
 * at once and not announced as arrivals.
 */
export function PrBuckets({
  prsByBucket,
  pending,
  filters,
  currentUserLogin,
  onSelectPr,
  onStartReview,
  onEnableAutoMerge,
}: PrBucketsProps): ReactNode {
  const rowsOf = (bucket: PrBucket): PrBucketRow[] =>
    selectPrBucketRows({ bucket, prs: prsByBucket[bucket], pending, filters });
  const entries = useHeldList({
    items: prBucketsInOrder.flatMap(rowsOf),
    keyOf: prBucketRowKey,
    placementOf: bucketOfRow,
  });

  /** on the author's own rows only: an assignee's auto-merge would merge in their name */
  const renderEnableAutoMerge = (pr: PrSummary): ReactNode =>
    pr.canEnableAutoMerge &&
    currentUserLogin !== undefined &&
    pr.creator?.login === currentUserLogin ? (
      <EnableAutoMergeButton
        skipCi={pr.autoMergeSkipCi}
        onEnableAutoMerge={(options) => onEnableAutoMerge(pr, options)}
      />
    ) : null;

  const entriesOf = (bucket: PrBucket): PrBucketEntry[] =>
    entries.filter((entry) => entry.placement === bucket);
  const isShown = (bucket: PrBucket): boolean =>
    isBucketSectionShown(prsByBucket[bucket], pending, entriesOf(bucket));

  const hasPrsRequestingAttention =
    isShown("re-requested-reviews") ||
    isShown("requested-reviews") ||
    isShown("ready-to-merge") ||
    isShown("changes-requested");
  const hasPrsInProgress =
    isShown("opened-missing-review-request") ||
    isShown("drafts") ||
    isShown("waiting-for-review");

  return (
    <Columns>
      {hasPrsRequestingAttention ? (
        <PrGroupSection title={prBucketGroupTitles["requesting-attention"]}>
          <PrBucketSection
            title="Re-Requested reviews"
            icon={<EyeglassesRegularIcon />}
            accent="brand"
            prs={prsByBucket["re-requested-reviews"]}
            pending={pending}
            entries={entriesOf("re-requested-reviews")}
            listed={rowsOf("re-requested-reviews").length}
            showReRequests={false}
            reviewRequestVerb="requested"
            currentUserLogin={currentUserLogin}
            onSelectPr={onSelectPr}
          />
          <PrBucketSection
            title="Requested reviews"
            icon={<EyeRegularIcon />}
            accent="brand"
            prs={prsByBucket["requested-reviews"]}
            pending={pending}
            entries={entriesOf("requested-reviews")}
            listed={rowsOf("requested-reviews").length}
            reviewRequestVerb="requested"
            currentUserLogin={currentUserLogin}
            renderAction={(pr) => (
              <StartReviewButton
                onStartReview={() => onStartReview(pr, "requested-reviews")}
              />
            )}
            onSelectPr={onSelectPr}
          />
          <PrBucketSection
            title="Ready to merge"
            icon={<CheckCircleRegularIcon />}
            accent="success"
            prs={prsByBucket["ready-to-merge"]}
            pending={pending}
            entries={entriesOf("ready-to-merge")}
            listed={rowsOf("ready-to-merge").length}
            reviewRequestVerb="requested"
            currentUserLogin={currentUserLogin}
            renderAction={renderEnableAutoMerge}
            onSelectPr={onSelectPr}
          />
          <PrBucketSection
            title="Changes requested"
            icon={<XCircleRegularIcon />}
            accent="danger"
            prs={prsByBucket["changes-requested"]}
            pending={pending}
            entries={entriesOf("changes-requested")}
            listed={rowsOf("changes-requested").length}
            showPassedChecks={false}
            reviewRequestVerb="requested"
            currentUserLogin={currentUserLogin}
            onSelectPr={onSelectPr}
          />
        </PrGroupSection>
      ) : null}

      {hasPrsInProgress ? (
        <PrGroupSection title={prBucketGroupTitles["in-progress"]}>
          <PrBucketSection
            title="Missing request for review"
            icon={<WarningRegularIcon />}
            accent="warning"
            prs={prsByBucket["opened-missing-review-request"]}
            pending={pending}
            entries={entriesOf("opened-missing-review-request")}
            listed={rowsOf("opened-missing-review-request").length}
            currentUserLogin={currentUserLogin}
            onSelectPr={onSelectPr}
          />
          <PrBucketSection
            title="Drafts"
            icon={<BarricadeRegularIcon />}
            prs={prsByBucket.drafts}
            pending={pending}
            entries={entriesOf("drafts")}
            listed={rowsOf("drafts").length}
            showDraft={false}
            showPassedChecks={false}
            currentUserLogin={currentUserLogin}
            onSelectPr={onSelectPr}
          />
          <PrBucketSection
            title="Waiting for review"
            icon={<ClockRegularIcon />}
            prs={prsByBucket["waiting-for-review"]}
            pending={pending}
            entries={entriesOf("waiting-for-review")}
            listed={rowsOf("waiting-for-review").length}
            currentUserLogin={currentUserLogin}
            renderAction={renderEnableAutoMerge}
            onSelectPr={onSelectPr}
          />
        </PrGroupSection>
      ) : null}
    </Columns>
  );
}
