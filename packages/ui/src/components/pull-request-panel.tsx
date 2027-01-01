import type {
  PrStatus,
  PullRequestCandidatesResponse,
  PullRequestDetail,
  PullRequestDetailResponse,
  PullRequestEdit,
  PullRequestSummary,
} from "@reviewflow/sdk";
import {
  checksConclusionOnHead,
  pluralOf,
  reviewflowPrStatus,
} from "@reviewflow/sdk";
import {
  AccentScope,
  ActionButton,
  Box,
  Button,
  Checkbox,
  CheckboxGroup,
  FormEditableSection,
  FormField,
  Icon,
  InputText,
  Tab,
  Tabs,
  Text,
  View,
  WarningMessage,
} from "alouette";
import { ChatCircleDotsRegularIcon } from "alouette-icons/phosphor-icons/ChatCircleDots";
import type { ReactNode } from "react";
import { useState } from "react";
import { usePullRequestDataSource } from "../dataSource.ts";
import { emojify } from "../services/emojify.ts";
import { errorToMessage } from "../services/errorToMessage.ts";
import { formatDataAge } from "../services/formatDataAge.ts";
import { isViewerAuthor } from "../services/isViewerAuthor.ts";
import { useUnsavedEdit } from "../services/useUnsavedEdit.ts";
import { LabelPill } from "./label-pill.tsx";
import {
  PullRequestConvertToDraft,
  PullRequestReadyForReview,
} from "./pull-request-actions-draft.tsx";
import {
  PullRequestMergeButton,
  PullRequestMergeStatus,
  PullRequestReopen,
} from "./pull-request-actions-merge.tsx";
import { CheckLine, PullRequestChecksSummary } from "./pull-request-checks.tsx";
import { PullRequestCommits } from "./pull-request-commits.tsx";
import { PersonAvatar } from "./pull-request-conversation-person.tsx";
import { PullRequestMergeBar } from "./pull-request-merge-bar.tsx";
import {
  PullRequestPartError,
  PullRequestPartPending,
  PullRequestPartReading,
} from "./pull-request-part-notice.tsx";
import {
  CoveredBottomContext,
  PullRequestPinnedBar,
} from "./pull-request-pinned-bar.tsx";
import { RepoName } from "./pull-request-repo-name.tsx";
import { PullRequestReview } from "./pull-request-review.tsx";
import { Reviewers } from "./pull-request-reviewers.tsx";
import { ChangeSize, MergeLine } from "./pull-request-status-line.tsx";
import { PullRequestTimeline } from "./pull-request-timeline.tsx";
import { TitledSection } from "./pull-request-titled-section.tsx";

/**
 * What the action components take: one edit written through the data source,
 * then GitHub's state read again.
 */
const useEditAndRefresh = ({
  detail,
  onEdited,
}: EditableProps): ((edit: PullRequestEdit) => Promise<void>) => {
  const { edit: writeEdit } = usePullRequestDataSource();
  return async (edit) => {
    await writeEdit(detail.pullRequest, edit);
    await onEdited(edit);
  };
};

interface EditableProps {
  detail: PullRequestDetailResponse;
  /** reads the pull request again once GitHub took the change */
  onEdited: (edit: PullRequestEdit) => Promise<void>;
}

/* --- header --- */

interface TitleEditorProps extends EditableProps {
  initial: string;
  onDone: () => void;
}

function TitleEditor({
  detail,
  onEdited,
  initial,
  onDone,
}: TitleEditorProps): ReactNode {
  const editAndRefresh = useEditAndRefresh({ detail, onEdited });
  const [title, setTitle] = useState(initial);
  useUnsavedEdit(() => title !== initial);
  return (
    <View className="flex-row flex-wrap items-center gap-xs">
      <InputText
        aria-label="Title"
        className="min-w-0 flex-1"
        value={title}
        onChangeText={setTitle}
      />
      <Button
        text="Cancel"
        accent="neutral"
        variant="soft"
        size="sm"
        onPress={onDone}
      />
      <ActionButton
        expectedDurationMs={1000}
        text="Save"
        accent="brand"
        variant="tonal"
        size="sm"
        disabled={title.trim() === ""}
        errorToMessage={errorToMessage}
        onPress={async () => {
          const edit: PullRequestEdit = { kind: "title", title };
          await editAndRefresh(edit);
          onDone();
        }}
      />
    </View>
  );
}

interface TitleTextProps {
  number: number;
  title: string;
}

function TitleText({ number, title }: TitleTextProps): ReactNode {
  return (
    <Text className="min-w-0 flex-1 font-heading-bold text-xl">
      <Text className="font-heading text-2xl text-muted">
        {`#${String(number)} `}
      </Text>
      {emojify(title)}
    </Text>
  );
}

/**
 * The header from a summary the data source holds, while GitHub is read: the
 * same title and branch line, without what only GitHub's answer carries.
 */
export function PullRequestSummaryHeader({
  summary,
}: {
  summary: PullRequestSummary;
}): ReactNode {
  return (
    <View className="gap-sm">
      <RepoName ownerRepo={summary.ownerRepo} />
      <TitleText number={summary.number} title={summary.title} />
      <MergeLine
        status={reviewflowPrStatus(summary)}
        author={summary.author}
        baseRef={summary.baseRef}
        headRef={summary.headRef}
      />
    </View>
  );
}

interface HeaderProps extends EditableProps {
  status: PrStatus | null;
}

/**
 * The header: the title and its number, Edit and the way out beside
 * them, and one line saying whose branch goes where.
 */
function Header({ detail, status, onEdited }: HeaderProps): ReactNode {
  const { pullRequest } = detail;
  const [editing, setEditing] = useState(false);

  return (
    <View className="gap-sm">
      <RepoName ownerRepo={pullRequest.ownerRepo} />
      {editing ? (
        <TitleEditor
          detail={detail}
          initial={pullRequest.title}
          onEdited={onEdited}
          onDone={() => {
            setEditing(false);
          }}
        />
      ) : (
        <View className="flex-row flex-wrap items-start gap-m">
          <TitleText number={pullRequest.number} title={pullRequest.title} />
          <View className="flex-row items-center gap-xs">
            {pullRequest.viewerCanUpdate ? (
              <Button
                text="Edit"
                accent="neutral"
                variant="tonal"
                size="sm"
                aria-label="Edit the title"
                onPress={() => {
                  setEditing(true);
                }}
              />
            ) : null}
          </View>
        </View>
      )}
      <MergeLine
        status={status}
        author={pullRequest.author?.login ?? null}
        baseRef={pullRequest.baseRef}
        headRef={pullRequest.headRef}
      >
        <Text className="text-sm text-muted">·</Text>
        <ChangeSize
          additions={pullRequest.additions}
          deletions={pullRequest.deletions}
        />
        <Text className="text-xs text-muted">
          {`· updated ${formatDataAge(pullRequest.updatedAt)}`}
        </Text>
      </MergeLine>
    </View>
  );
}

/* --- conversation --- */

interface SurfaceProps {
  title: string;
  children: ReactNode;
}

function Surface({ title, children }: SurfaceProps): ReactNode {
  return (
    <Box className="surface min-w-0 gap-m p-m">
      <Text className="font-heading-bold text-lg">{title}</Text>
      {children}
    </Box>
  );
}

function Checks({
  pullRequest,
}: {
  pullRequest: PullRequestDetail;
}): ReactNode {
  const checks = usePullRequestDataSource().usePart(pullRequest, "checks");
  return <PullRequestChecksSummary checks={checks} />;
}

/** Above every tab: a conflict is the one thing that blocks the merge whatever is being read. */
function ConflictWarning({
  pullRequest,
}: {
  pullRequest: PullRequestDetail;
}): ReactNode {
  if (pullRequest.mergeable !== "conflicting") return null;
  return (
    <WarningMessage>
      {`This branch has conflicts with ${pullRequest.baseRef} that must be resolved.`}
    </WarningMessage>
  );
}

/**
 * Counted from the threads GitHub listed, the ones the conversation shows and
 * resolves: reviewflow's own count would lag a resolve made here until its
 * webhook lands. Past the 100 threads read, it undercounts.
 */
function UnresolvedThreads({
  pullRequest,
}: {
  pullRequest: PullRequestDetail;
}): ReactNode {
  const { value } = usePullRequestDataSource().usePart(pullRequest, "timeline");
  const unresolved = (value?.timeline ?? []).filter(
    (item) => item.kind === "thread" && !item.resolved,
  ).length;
  if (unresolved === 0) return null;
  return (
    <View className="flex-row items-start gap-xs">
      <AccentScope accent="warning">
        <View className="h-[20px] justify-center">
          <Icon
            icon={<ChatCircleDotsRegularIcon />}
            size={16}
            className="text-accent"
          />
        </View>
      </AccentScope>
      <Text className="min-w-0 flex-1 text-sm">
        {pluralOf(unresolved, "unresolved thread")}
      </Text>
    </View>
  );
}

/**
 * GitHub's merge box, minus its buttons, at the top of the sidebar: what
 * stands between the pull request and a review. On a draft that is the
 * operator's own move, so it leads.
 */
function Status({ detail, onEdited }: EditableProps): ReactNode {
  const { pullRequest } = detail;
  const editAndRefresh = useEditAndRefresh({ detail, onEdited });
  if (pullRequest.state === "merged") return null;
  if (pullRequest.state === "closed") {
    return (
      <View className="gap-sm">
        <Text className="font-heading-bold text-xl">Status</Text>
        <Text className="text-sm">This pull request is closed.</Text>
      </View>
    );
  }

  return (
    <View className="gap-sm">
      <Text className="font-heading-bold text-xl">Status</Text>
      <PullRequestReadyForReview detail={detail} onEdit={editAndRefresh} />
      <Checks pullRequest={pullRequest} />
      <UnresolvedThreads pullRequest={pullRequest} />
      <PullRequestMergeStatus detail={detail} onEdit={editAndRefresh} />
    </View>
  );
}

/** Every check of the head commit, failures first, the passing ones too. */
function ChecksTab({
  pullRequest,
}: {
  pullRequest: PullRequestDetail;
}): ReactNode {
  const { value, error, reading } = usePullRequestDataSource().usePart(
    pullRequest,
    "checks",
  );
  if (value === null) {
    return <PullRequestPartPending error={error} what="the checks" />;
  }
  const { checks, checksTotal } = value;
  const unlisted = checksTotal - checks.length;
  return (
    <Surface title={`Checks (${String(checksTotal)})`}>
      <PullRequestPartReading reading={reading} />
      <PullRequestPartError error={error} />
      {checksTotal === 0 ? (
        <Text className="text-sm text-muted">no checks</Text>
      ) : (
        <View className="gap-xs">
          {checks.map((check) => (
            <CheckLine key={check.name} check={check} />
          ))}
          {unlisted > 0 ? (
            <Text className="text-sm text-muted">
              {`${String(unlisted)} more not listed`}
            </Text>
          ) : null}
        </View>
      )}
    </Surface>
  );
}

/* --- sidebar --- */

interface CandidatesProps extends EditableProps {
  /** what the editors offer; null until GitHub answered, the editors read-only */
  candidates: PullRequestCandidatesResponse | null;
}

interface AssigneesValues {
  assignees: string[];
}

function AssigneesSummary({
  pullRequest,
}: {
  pullRequest: PullRequestDetail;
}): ReactNode {
  if (pullRequest.assignees.length === 0) {
    return <Text className="text-sm text-muted">No one assigned</Text>;
  }
  return (
    <View className="gap-xs">
      {pullRequest.assignees.map((assignee) => (
        <View key={assignee.login} className="flex-row items-center gap-xs">
          <PersonAvatar person={assignee} />
          <Text className="min-w-0 flex-1 text-sm" numberOfLines={1}>
            {assignee.login}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Current assignees first, then the repository's assignable users. */
function Assignees({
  detail,
  candidates,
  onEdited,
}: CandidatesProps): ReactNode {
  const { pullRequest } = detail;
  const editAndRefresh = useEditAndRefresh({ detail, onEdited });
  const current = pullRequest.assignees.map(({ login }) => login);
  const offered = [
    ...new Set([
      ...current,
      ...(candidates?.assigneeCandidates ?? []).map(({ login }) => login),
    ]),
  ];

  if (!pullRequest.viewerCanUpdate || candidates === null) {
    return (
      <TitledSection title="Assignees">
        <AssigneesSummary pullRequest={pullRequest} />
      </TitledSection>
    );
  }

  return (
    <FormEditableSection<AssigneesValues>
      submitExpectedDurationMs={1000}
      title="Assignees"
      editAriaLabel="Edit the pull request's assignees"
      cancelLabel="Cancel"
      submitLabel="Save"
      submitErrorToMessage={errorToMessage}
      defaultValues={{ assignees: current }}
      render={({ control }) => (
        <FormField
          control={control}
          name="assignees"
          label="Assign to"
          render={({ field, labelId }) => (
            <CheckboxGroup
              values={field.value}
              aria-labelledby={labelId}
              onValuesChange={field.onChange}
            >
              <View className="gap-xxs">
                {offered.map((login) => (
                  <Checkbox key={login} value={login} label={login} />
                ))}
              </View>
            </CheckboxGroup>
          )}
        />
      )}
      onSubmit={async ({ assignees }) => {
        const before = new Set(current);
        const after = new Set(assignees);
        const edit: PullRequestEdit = {
          kind: "assignees",
          add: assignees.filter((login) => !before.has(login)),
          remove: current.filter((login) => !after.has(login)),
        };
        await editAndRefresh(edit);
      }}
    >
      <AssigneesSummary pullRequest={pullRequest} />
    </FormEditableSection>
  );
}

interface LabelsValues {
  labels: string[];
}

function Labels({ detail, candidates, onEdited }: CandidatesProps): ReactNode {
  const { pullRequest } = detail;
  const editAndRefresh = useEditAndRefresh({ detail, onEdited });
  const current = pullRequest.labels.map(({ name }) => name);
  const offered = [
    ...new Set([
      ...current,
      ...(candidates?.repoLabels ?? []).map(({ name }) => name),
    ]),
  ];
  const summary =
    pullRequest.labels.length === 0 ? (
      <Text className="text-sm text-muted">None yet</Text>
    ) : (
      <View className="flex-row flex-wrap gap-xxs">
        {pullRequest.labels.map((label) => (
          <LabelPill key={label.name} label={label} />
        ))}
      </View>
    );

  if (!pullRequest.viewerCanUpdate || candidates === null) {
    return <TitledSection title="Labels">{summary}</TitledSection>;
  }

  return (
    <FormEditableSection<LabelsValues>
      submitExpectedDurationMs={1000}
      title="Labels"
      editAriaLabel="Edit the pull request's labels"
      cancelLabel="Cancel"
      submitLabel="Save"
      submitErrorToMessage={errorToMessage}
      defaultValues={{ labels: current }}
      render={({ control }) => (
        <FormField
          control={control}
          name="labels"
          label="Apply labels"
          render={({ field, labelId }) => (
            <CheckboxGroup
              values={field.value}
              aria-labelledby={labelId}
              onValuesChange={field.onChange}
            >
              <View className="gap-xxs">
                {offered.map((name) => (
                  <Checkbox key={name} value={name} label={emojify(name)} />
                ))}
              </View>
            </CheckboxGroup>
          )}
        />
      )}
      onSubmit={async ({ labels }) => {
        const before = new Set(current);
        const after = new Set(labels);
        const edit: PullRequestEdit = {
          kind: "labels",
          add: labels.filter((name) => !before.has(name)),
          remove: current.filter((name) => !after.has(name)),
        };
        await editAndRefresh(edit);
      }}
    >
      {summary}
    </FormEditableSection>
  );
}

/** The status, then GitHub's sidebar order: reviewers, assignees, labels. */
interface SidebarProps extends CandidatesProps {
  /** why the editors stay read-only, when GitHub refused what they offer */
  candidatesError: string | null;
}

function Sidebar({
  detail,
  candidates,
  candidatesError,
  onEdited,
}: SidebarProps): ReactNode {
  const editAndRefresh = useEditAndRefresh({ detail, onEdited });
  return (
    <View className="gap-xxl md:w-[296px] md:shrink-0">
      {(candidates?.errors ?? []).map((error) => (
        <WarningMessage key={error}>{error}</WarningMessage>
      ))}
      {candidatesError === null ? null : (
        <WarningMessage>
          {`Reviewers, assignees and labels cannot be edited: ${candidatesError}`}
        </WarningMessage>
      )}
      <Status detail={detail} onEdited={onEdited} />

      <View className="gap-xs">
        <Reviewers
          detail={detail}
          candidates={candidates}
          onEdit={editAndRefresh}
        />
        <PullRequestConvertToDraft detail={detail} onEdit={editAndRefresh} />
      </View>

      <Assignees detail={detail} candidates={candidates} onEdited={onEdited} />

      <Labels detail={detail} candidates={candidates} onEdited={onEdited} />
    </View>
  );
}

export type PullRequestTab = "checks" | "commits" | "review" | "timeline";

export const isPullRequestTab = (value: unknown): value is PullRequestTab =>
  value === "checks" ||
  value === "commits" ||
  value === "timeline" ||
  value === "review";

/** The timeline opens on the description, as GitHub's first comment. */
/**
 * The candidates are read here, by the only tab whose editors offer them:
 * opening a pull request on another tab asks GitHub for none.
 */
function TimelineTab({ detail, onEdited }: EditableProps): ReactNode {
  const { value: candidates, error: candidatesError } =
    usePullRequestDataSource().useCandidates(detail.pullRequest);
  return (
    <View className="flex-col gap-l md:flex-row md:items-start">
      <View className="min-w-0 gap-m md:flex-1">
        <PullRequestTimeline detail={detail} onEdited={onEdited} />
      </View>
      <Sidebar
        detail={detail}
        candidates={candidates}
        candidatesError={candidatesError}
        onEdited={onEdited}
      />
    </View>
  );
}

/** Beside the tabs, so the merge and the reopen are in reach from every tab. */
function PullRequestActions({
  detail,
  onEdited,
  mergeAsked,
}: EditableProps & {
  /** the merge bar holds it: one way to merge on screen */
  mergeAsked: boolean;
}): ReactNode {
  const onEdit = useEditAndRefresh({ detail, onEdited });
  // what GitHub allows the viewer is not in reviewflow's copy
  if (detail.source === "reviewflow") return null;
  return (
    <View className="flex-row flex-wrap items-center gap-xs">
      <PullRequestReopen detail={detail} onEdit={onEdit} />
      {mergeAsked ? null : (
        <PullRequestMergeButton detail={detail} onEdit={onEdit} />
      )}
    </View>
  );
}

export interface MergeConfirmation {
  /** the bar was dismissed, or did what it was asked */
  onClose: () => void;
}

export interface PullRequestPanelProps extends EditableProps {
  /** reviewflow's copy, where the review status comes from; null without reviewflow */
  summary: PullRequestSummary | null;
  /** absent: the first tab, Review for a reviewer and Conversation for the author */
  tab?: PullRequestTab;
  onTabChange: (tab: PullRequestTab) => void;
  /** the commit whose diff is open on the Commits tab; absent: the tab holds it */
  openCommit?: string | null;
  onOpenCommitChange?: (oid: string | null) => void;
  /** opens the Review tab's files on the changes since the viewer's last review */
  openSinceLastReview?: boolean;
  /** see `PullRequestScreenProps` */
  mergeConfirmation?: MergeConfirmation;
  /** at the start of the title pinned while scrolling: a back button */
  pinnedStart?: ReactNode;
  /** at the end of the title pinned while scrolling */
  pinnedEnd?: ReactNode;
}

/**
 * One pull request as GitHub reports it now, laid out as GitHub's own page —
 * the header, then Timeline (the description, a status box and a narrow
 * sidebar), Commits, Checks and Review — with the edits the operator makes
 * before asking for a review. Every edit is GitHub's to refuse, and the panel
 * re-reads the pull request after it, so nothing on screen is the request
 * echoed back.
 */
export function PullRequestPanel({
  detail,
  summary,
  onEdited,
  tab: tabProp,
  onTabChange,
  openCommit,
  onOpenCommitChange,
  openSinceLastReview,
  mergeConfirmation,
  pinnedStart,
  pinnedEnd,
}: PullRequestPanelProps): ReactNode {
  const { pullRequest, errors } = detail;
  // reviewflow's review status, never recomputed from GitHub's: without its summary, an open pull request shows none
  const status = reviewflowPrStatus({
    state: pullRequest.state,
    reviewState: summary?.reviewState ?? null,
    checksConclusion: checksConclusionOnHead(summary, pullRequest.headSha),
  });
  const checks = usePullRequestDataSource().usePart(
    pullRequest,
    "checks",
  ).value;
  const viewerIsAuthor = isViewerAuthor(detail);
  const [mergeBarHeight, setMergeBarHeight] = useState(0);
  const tab = tabProp ?? (viewerIsAuthor ? "timeline" : "review");
  const reviewTab = (
    <Tab
      value="review"
      label={`Review (${pluralOf(pullRequest.changedFiles, "file")})`}
    />
  );
  const tabContent = ((): ReactNode => {
    if (tab === "commits") {
      return (
        <PullRequestCommits
          detail={detail}
          openCommit={openCommit}
          onEdited={onEdited}
          onOpenCommitChange={onOpenCommitChange}
        />
      );
    }
    if (tab === "checks") return <ChecksTab pullRequest={pullRequest} />;
    if (tab === "review") {
      return (
        <PullRequestReview
          detail={detail}
          openSinceLastReview={openSinceLastReview}
          onEdited={onEdited}
        />
      );
    }
    return <TimelineTab detail={detail} onEdited={onEdited} />;
  })();
  return (
    <View className="gap-l">
      {errors.map((error) => (
        <WarningMessage key={error}>{error}</WarningMessage>
      ))}
      <Header detail={detail} status={status} onEdited={onEdited} />
      <ConflictWarning pullRequest={pullRequest} />
      <PullRequestPinnedBar
        start={pinnedStart}
        end={pinnedEnd}
        status={status}
        number={pullRequest.number}
        title={pullRequest.title}
        below={
          <CoveredBottomContext
            value={mergeConfirmation === undefined ? 0 : mergeBarHeight}
          >
            {tabContent}
          </CoveredBottomContext>
        }
      >
        <View className="flex-row flex-wrap items-center justify-between gap-sm">
          <Tabs
            aria-label="Pull request sections"
            value={tab}
            onValueChange={(next) => {
              if (isPullRequestTab(next)) onTabChange(next);
            }}
          >
            {viewerIsAuthor ? null : reviewTab}
            <Tab value="timeline" label="Conversation" />
            <Tab
              value="commits"
              label={`Commits (${String(pullRequest.commitsTotal)})`}
            />
            <Tab
              value="checks"
              label={
                checks === null
                  ? "Checks"
                  : `Checks (${String(checks.checksTotal)})`
              }
            />
            {viewerIsAuthor ? reviewTab : null}
          </Tabs>
          <PullRequestActions
            detail={detail}
            mergeAsked={mergeConfirmation !== undefined}
            onEdited={onEdited}
          />
        </View>
      </PullRequestPinnedBar>
      {mergeConfirmation === undefined ? null : (
        <PullRequestMergeBar
          pullRequest={pullRequest}
          onClose={mergeConfirmation.onClose}
          onHeightChange={setMergeBarHeight}
        />
      )}
    </View>
  );
}
