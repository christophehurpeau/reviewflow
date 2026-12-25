import type {
  LocalOnlyIgnored,
  ProcessInside,
  UncommittedFile,
  WorktreeRemovalResult,
  WorktreeRemovalStatus,
} from "@reviewflow/sdk";
import {
  formatRelativeDate,
  pluralOf,
  uncommittedFilesLimit,
  withDiscardedFiles,
  worktreeRemovalRefusals,
} from "@reviewflow/sdk";
import {
  Button,
  Checkbox,
  Code,
  ConfirmationMessage,
  IndeterminateCircularProgress,
  Text,
  View,
  WarningAlertDialog,
  WarningMessage,
} from "alouette";
import { TrashRegularIcon } from "alouette-icons/phosphor-icons/Trash";
import type { ReactNode } from "react";
import { useRef, useState } from "react";
import { errorToMessage } from "../services/errorToMessage.ts";

const visibleIgnored = 10;
const visibleProcesses = 10;

interface ProcessEntryProps {
  process: ProcessInside;
}

function ProcessEntry({ process }: ProcessEntryProps): ReactNode {
  const details = [
    process.launchedBy === null ? null : `from ${process.launchedBy}`,
    `pid ${String(process.pid)}`,
    process.startedAt === null
      ? null
      : `started ${formatRelativeDate(process.startedAt)}`,
  ].filter((detail) => detail !== null);
  return (
    <View className="flex-row flex-wrap items-center gap-xs">
      <Code>{process.command}</Code>
      <Text className="text-sm text-muted">{details.join(", ")}</Text>
    </View>
  );
}

export interface ProcessesInsideProps {
  processes: ProcessInside[] | null;
}

/** Names what the processes refusal counts, so the reader knows which window or tab to close. */
export function ProcessesInside({
  processes,
}: ProcessesInsideProps): ReactNode {
  if (processes === null || processes.length === 0) return null;
  const hidden = processes.length - visibleProcesses;
  return (
    <View className="gap-xxs">
      {processes.slice(0, visibleProcesses).map((process) => (
        <ProcessEntry key={process.pid} process={process} />
      ))}
      {hidden > 0 ? (
        <Text className="text-sm text-muted">{`and ${String(hidden)} more`}</Text>
      ) : null}
    </View>
  );
}

interface IgnoredEntryProps {
  entry: LocalOnlyIgnored;
}

/**
 * Each path is prefixed `./` because a bare `~/…` (an agent writing to an
 * unexpanded home path) reads as the home directory.
 */
function IgnoredEntry({ entry }: IgnoredEntryProps): ReactNode {
  if (entry.kind === "file") return <Code>{`./${entry.path}`}</Code>;
  if (entry.kind === "directory") {
    return (
      <View className="flex-row flex-wrap items-center gap-xs">
        <Code>{`./${entry.path}/`}</Code>
        <Text className="text-sm text-muted">
          {pluralOf(entry.files, "file")}
        </Text>
      </View>
    );
  }
  return (
    <View className="flex-row flex-wrap items-center gap-xs">
      <Code>{`./${entry.path}/`}</Code>
      <Text className="text-sm text-muted">
        dependencies or build output, not read
      </Text>
    </View>
  );
}

export interface IgnoredFilesProps {
  entries: LocalOnlyIgnored[];
}

/** Not a guard: an ignored file is usually disposable, so the reader decides. */
export function IgnoredFiles({ entries }: IgnoredFilesProps): ReactNode {
  if (entries.length === 0) return null;
  const hidden = entries.length - visibleIgnored;
  return (
    <View className="gap-xxs">
      <WarningMessage variant="flat">
        Lost with the worktree: ignored by git, so not counted as uncommitted,
        real files and not symlinks, and the main checkout has no copy. Move
        them out first if you need them.
      </WarningMessage>
      {entries.slice(0, visibleIgnored).map((entry) => (
        <IgnoredEntry key={entry.path} entry={entry} />
      ))}
      {hidden > 0 ? (
        <Text className="text-sm text-muted">{`and ${String(hidden)} more`}</Text>
      ) : null}
    </View>
  );
}

export interface DiscardFilesChoiceProps {
  /** `WorktreeRemovalStatus.uncommittedFiles`: null when they cannot be approved one by one */
  files: UncommittedFile[] | null;
  /** the paths approved so far */
  approved: ReadonlySet<string>;
  onToggle: (path: string, approved: boolean) => void;
}

/**
 * One box per uncommitted file and none for all of them: the box is the proof
 * that this file's name was read before it is lost.
 */
export function DiscardFilesChoice({
  files,
  approved,
  onToggle,
}: DiscardFilesChoiceProps): ReactNode {
  if (files === null) {
    return (
      <Text className="text-sm text-muted">
        {`They cannot be discarded from here: there are ${String(uncommittedFilesLimit)} or more, or one is a repository of its own.`}
      </Text>
    );
  }
  if (files.length === 0) return null;
  return (
    <View className="gap-xxs">
      <Text className="text-sm text-muted">
        Or check every file you agree to lose. Its changes are discarded with
        the worktree and cannot be recovered.
      </Text>
      {files.map(({ path, kind }) => (
        <Checkbox
          key={path}
          label={`./${path} (${kind})`}
          accent="danger"
          checked={approved.has(path)}
          onValueChange={(checked) => {
            onToggle(path, checked);
          }}
        />
      ))}
    </View>
  );
}

/** What a confirmation reads before it offers the removal. */
export interface WorktreeRemovalCheck {
  status: WorktreeRemovalStatus;
  /** the branch's work is demonstrably spent (a merged pull request): the branch box starts checked */
  branchSpent: boolean;
  /** under the refusals, e.g. why no pull request could prove a commit pushed */
  notice: string | null;
}

export interface WorktreeRemovalMessagesProps {
  check: WorktreeRemovalCheck;
}

/** Every refusal, or the all-clear; the processes inside; the notice; then the ignored files the removal takes. */
export function WorktreeRemovalMessages({
  check,
}: WorktreeRemovalMessagesProps): ReactNode {
  const refusals = worktreeRemovalRefusals(check.status);
  return (
    <>
      {refusals.map((refusal) => (
        <WarningMessage key={refusal} variant="flat">
          {refusal}
        </WarningMessage>
      ))}
      {refusals.length === 0 ? (
        <ConfirmationMessage variant="flat">
          No uncommitted file, every commit is on a remote branch or in a pull
          request, and nothing runs inside.
        </ConfirmationMessage>
      ) : null}
      <ProcessesInside processes={check.status.processesInside} />
      {check.notice === null ? null : (
        <Text className="text-sm text-muted">{check.notice}</Text>
      )}
      <IgnoredFiles entries={check.status.localOnlyIgnored} />
    </>
  );
}

interface CheckState {
  check: WorktreeRemovalCheck | null;
  error: string | null;
}

const unread: CheckState = { check: null, error: null };

/** a `git status` and a process scan: answered in about a second */
const expectedCheckDurationMs = 1000;

function CheckInProgress(): ReactNode {
  return (
    <View
      className="flex-row items-center gap-xs"
      role="status"
      aria-label="Checking the worktree"
    >
      <IndeterminateCircularProgress
        loading
        expectedDurationMs={expectedCheckDurationMs}
        size="xs"
      />
      <Text className="flex-1 text-sm text-muted">
        Checking for uncommitted files, unpushed commits and processes inside…
      </Text>
    </View>
  );
}

const branchDetails =
  "Only the local branch: git refuses while it is unmerged, and the remote is never touched.";

/**
 * A host that can end the processes running inside the worktree itself offers
 * it as a box under the refusals, with its own wording.
 */
export interface CloseProcessesOption {
  label: string;
  /** under the box, like the branch box's */
  details?: string;
}

/** What the confirmation asked for beyond the branch; only passed with a `closeProcessesOption` or `canDiscardFiles`. */
export interface RemoveWorktreeOptions {
  /** the host ends the processes inside before its server reads the refusals again */
  closeProcesses: boolean;
  /**
   * Every uncommitted file, each approved, for `prepareWorktreeRemoval`; empty
   * when there is none.
   */
  discardFiles: UncommittedFile[];
}

export interface RemoveWorktreeConfirmationProps {
  /** named before git answers anything */
  path: string;
  /** read on every opening: an answer kept from the last one could let a changed worktree through */
  readCheck: () => Promise<WorktreeRemovalCheck>;
  /**
   * runs the removal; the server reads every refusal again first. `options`
   * is passed only with a `closeProcessesOption` or `canDiscardFiles`.
   */
  onRemove: (
    deleteBranch: boolean,
    options?: RemoveWorktreeOptions,
  ) => Promise<WorktreeRemovalResult>;
  /** after the removal, the branch's refusal included */
  onRemoved: (result: WorktreeRemovalResult) => void;
  /** "Remove this worktree?" unless set */
  title?: string;
  /** the dialog's confirm button; "Remove" unless set */
  confirmText?: string;
  /**
   * The sentence under the title, e.g. naming what else the removal does;
   * inline content only, as it renders in the dialog's description `Text`.
   */
  description?: ReactNode;
  /**
   * Offers to end the processes inside, unchecked, when the read counts any:
   * checked, they no longer disable the confirm button, every other refusal
   * still does, and the server's own refusal shows in place. None unless set.
   */
  closeProcessesOption?: CloseProcessesOption;
  /**
   * The host's server takes `RemoveWorktreeOptions.discardFiles`: a box per
   * uncommitted file is offered, and once all are checked they no longer
   * disable the confirm button. False unless set.
   */
  canDiscardFiles?: boolean;
}

export interface RemoveWorktreeButtonProps extends RemoveWorktreeConfirmationProps {
  /** why the button cannot be pressed at all */
  disabledReason?: string | null;
  /** a removal of this worktree is running: the button says so and cannot be pressed */
  pending?: boolean;
  /** the button's label; "Remove" unless set */
  text?: string;
  /** the button's label while `pending`; "Removing…" unless set */
  pendingText?: string;
}

export interface RemoveWorktreeConfirmation {
  /** opens the confirmation and reads the worktree again: call it from the gesture */
  open: () => void;
  /** render it once, wherever: it is a dialog, shown only once opened */
  dialog: ReactNode;
}

const defaultDescription =
  "Its directory is deleted from disk. git refuses on its own if a file changed since this check.";

/**
 * The confirmation that removes a worktree, opened by whatever gesture the
 * host has — a menu item as well as `RemoveWorktreeButton`'s button. It reads
 * what the removal would lose on every opening. Its confirm button stays
 * disabled until that read proves no uncommitted file, no commit only here, no
 * lock and no process inside; an unread or failed read disables it too, since
 * nothing is proven. A host's `closeProcessesOption` lifts the process one
 * alone, once checked, and `canDiscardFiles` the uncommitted files, once each
 * of them is. A `WarningAlertDialog`: one of the buttons deletes
 * files, and the icon says so before the copy is read.
 */
export function useRemoveWorktreeConfirmation({
  path,
  readCheck,
  onRemove,
  onRemoved,
  title = "Remove this worktree?",
  confirmText = "Remove",
  description = defaultDescription,
  closeProcessesOption,
  canDiscardFiles = false,
}: RemoveWorktreeConfirmationProps): RemoveWorktreeConfirmation {
  const [confirming, setConfirming] = useState(false);
  const [read, setRead] = useState<CheckState>(unread);
  const [pickedDeleteBranch, setPickedDeleteBranch] = useState<boolean | null>(
    null,
  );
  const [pickedCloseProcesses, setPickedCloseProcesses] = useState(false);
  const [approvedPaths, setApprovedPaths] = useState<ReadonlySet<string>>(
    new Set(),
  );
  // an answer to an earlier opening must not land in this one
  const opening = useRef(0);
  const { check } = read;
  const branch = check?.status.branch ?? null;
  const deleteBranch =
    pickedDeleteBranch ?? (branch !== null && check?.branchSpent === true);
  const offersCloseProcesses =
    closeProcessesOption !== undefined &&
    (check?.status.processesInside?.length ?? 0) > 0;
  const closeProcesses = offersCloseProcesses && pickedCloseProcesses;
  const offersDiscardFiles =
    canDiscardFiles &&
    check !== null &&
    check.status.modified + check.status.untracked > 0;
  const discardFiles = offersDiscardFiles
    ? (check.status.uncommittedFiles ?? []).filter(({ path }) =>
        approvedPaths.has(path),
      )
    : [];
  // the host ends the processes and discards the files itself, so only the other refusals count here
  const removable = ((): boolean => {
    if (check === null) return false;
    const status = offersDiscardFiles
      ? withDiscardedFiles(check.status, discardFiles)
      : check.status;
    return (
      worktreeRemovalRefusals(
        closeProcesses ? { ...status, processesInside: [] } : status,
      ).length === 0
    );
  })();

  const open = (): void => {
    opening.current += 1;
    const current = opening.current;
    setConfirming(true);
    setRead(unread);
    setPickedDeleteBranch(null);
    setPickedCloseProcesses(false);
    setApprovedPaths(new Set());
    readCheck().then(
      (answer) => {
        if (opening.current === current) {
          setRead({ check: answer, error: null });
        }
      },
      (error: unknown) => {
        if (opening.current === current) {
          setRead({ check: null, error: errorToMessage(error) });
        }
      },
    );
  };

  const close = (): void => {
    opening.current += 1;
    setConfirming(false);
    setRead(unread);
  };

  const body = ((): ReactNode => {
    if (read.error !== null) {
      return (
        <WarningMessage variant="flat">
          {`Could not read the worktree: ${read.error}. ${confirmText} stays disabled until it can be.`}
        </WarningMessage>
      );
    }
    if (check === null) return <CheckInProgress />;
    return <WorktreeRemovalMessages check={check} />;
  })();

  return {
    open,
    dialog: (
      <WarningAlertDialog
        expectedDurationMs={1000}
        visible={confirming}
        title={title}
        confirmText={confirmText}
        primaryAction="cancel"
        confirmDisabled={!removable}
        errorToMessage={errorToMessage}
        content={
          <View className="gap-sm">
            <Code>{path}</Code>
            {body}
            {offersDiscardFiles ? (
              <DiscardFilesChoice
                files={check.status.uncommittedFiles}
                approved={approvedPaths}
                onToggle={(filePath, approved) => {
                  setApprovedPaths((current) => {
                    const next = new Set(current);
                    if (approved) next.add(filePath);
                    else next.delete(filePath);
                    return next;
                  });
                }}
              />
            ) : null}
            {offersCloseProcesses ? (
              <View className="gap-xxs">
                <Checkbox
                  label={closeProcessesOption.label}
                  checked={pickedCloseProcesses}
                  onValueChange={setPickedCloseProcesses}
                />
                {closeProcessesOption.details === undefined ? null : (
                  <Text className="text-sm text-muted">
                    {closeProcessesOption.details}
                  </Text>
                )}
              </View>
            ) : null}
            {branch === null || check === null ? null : (
              <View className="gap-xxs">
                <Checkbox
                  label={`Also delete the branch ${branch}`}
                  checked={deleteBranch}
                  onValueChange={setPickedDeleteBranch}
                />
                <Text className="text-sm text-muted">{branchDetails}</Text>
              </View>
            )}
          </View>
        }
        onConfirm={async () => {
          const result = await (closeProcessesOption === undefined &&
          !canDiscardFiles
            ? onRemove(deleteBranch)
            : onRemove(deleteBranch, { closeProcesses, discardFiles }));
          close();
          onRemoved(result);
        }}
        onCancel={close}
      >
        {description}
      </WarningAlertDialog>
    ),
  };
}

/** `useRemoveWorktreeConfirmation` behind a button of its own. */
export function RemoveWorktreeButton({
  disabledReason = null,
  pending = false,
  text = "Remove",
  pendingText = "Removing…",
  ...confirmationProps
}: RemoveWorktreeButtonProps): ReactNode {
  const { open, dialog } = useRemoveWorktreeConfirmation(confirmationProps);
  const { path } = confirmationProps;
  return (
    <>
      <Button
        text={pending ? pendingText : text}
        icon={<TrashRegularIcon />}
        size="sm"
        variant="tonal"
        accent="danger"
        aria-label={`${pending ? pendingText : text}: ${path}`}
        disabledReason={pending ? pendingText : disabledReason}
        onPress={open}
      />
      {dialog}
    </>
  );
}
