import type {
  BranchCleanupCandidate,
  BranchCleanupResponse,
  BranchCleanupResult,
  BranchCleanupWorktree,
} from "@reviewflow/sdk";
import {
  branchCleanupRefusals,
  isBranchCleanupSuggested,
  pluralOf,
} from "@reviewflow/sdk";
import {
  ActionButton,
  Button,
  Checkbox,
  ConfirmationMessage,
  IndeterminateCircularProgress,
  Text,
  View,
  WarningAlertDialog,
  WarningMessage,
} from "alouette";
import { BroomRegularIcon } from "alouette-icons/phosphor-icons/Broom";
import type { ReactNode } from "react";
import { useRef, useState } from "react";
import { errorToMessage } from "../services/errorToMessage.ts";

const spentReason = ({
  merged,
  pullRequest,
}: BranchCleanupCandidate): string => {
  if (pullRequest !== null) {
    const outcome = pullRequest.state === "MERGED" ? "merged" : "closed";
    return `#${String(pullRequest.number)} ${outcome}: ${pullRequest.title}`;
  }
  return merged
    ? "Every commit is in the base."
    : "Its remote branch was deleted.";
};

const describeWorktree = ({
  path,
  localOnlyIgnored,
}: BranchCleanupWorktree): string => {
  const ignored = localOnlyIgnored
    .filter(({ kind }) => kind !== "regenerable")
    .map((entry) => entry.path);
  return ignored.length === 0
    ? `Its worktree is removed too: ${path}`
    : `Its worktree is removed too, with ignored files found nowhere else (${ignored.join(", ")}): ${path}`;
};

interface CandidateRowProps {
  candidate: BranchCleanupCandidate;
  checked: boolean;
  onToggle: (checked: boolean) => void;
}

function CandidateRow({
  candidate,
  checked,
  onToggle,
}: CandidateRowProps): ReactNode {
  const refusals = branchCleanupRefusals(candidate);
  return (
    <View className="gap-xxs">
      <Checkbox
        label={candidate.name}
        checked={checked}
        disabled={refusals.length > 0}
        onValueChange={onToggle}
      />
      <View className="gap-xxs pl-xl">
        <Text className="text-sm text-muted">{spentReason(candidate)}</Text>
        {refusals.length === 0 ? null : (
          <Text className="text-sm">{`Kept: ${refusals.join(" ")}`}</Text>
        )}
        {refusals.length > 0 || candidate.worktree === null ? null : (
          <Text className="text-sm text-muted">
            {describeWorktree(candidate.worktree)}
          </Text>
        )}
      </View>
    </View>
  );
}

/** What can be deleted first, in the order read. */
const deletableFirst = (
  candidates: BranchCleanupCandidate[],
): BranchCleanupCandidate[] =>
  candidates.toSorted(
    (left, right) =>
      Number(branchCleanupRefusals(left).length > 0) -
      Number(branchCleanupRefusals(right).length > 0),
  );

interface CandidateListProps {
  cleanup: BranchCleanupResponse;
  picked: ReadonlySet<string>;
  onToggle: (name: string, checked: boolean) => void;
}

function CandidateList({
  cleanup: { candidates, pullRequestsError },
  picked,
  onToggle,
}: CandidateListProps): ReactNode {
  return (
    <View className="gap-m">
      {pullRequestsError === null ? null : (
        <WarningMessage variant="flat">
          {`GitHub could not be read (${pullRequestsError}): no pull request proves a commit saved.`}
        </WarningMessage>
      )}
      {candidates.length === 0 ? (
        <Text>Nothing to clean up anymore.</Text>
      ) : null}
      {deletableFirst(candidates).map((candidate) => (
        <CandidateRow
          key={candidate.name}
          candidate={candidate}
          checked={picked.has(candidate.name)}
          onToggle={(checked) => {
            onToggle(candidate.name, checked);
          }}
        />
      ))}
    </View>
  );
}

const noneRead = { cleanup: null, error: null };

interface CleanupRead {
  cleanup: BranchCleanupResponse | null;
  error: string | null;
}

export interface BranchCleanupButtonProps {
  /** read on every opening: what a deletion would lose may have changed */
  readCleanup: () => Promise<BranchCleanupResponse>;
  /** each refusal is read again by the server before its deletion */
  onCleanUp: (
    branches: Pick<BranchCleanupCandidate, "name" | "sha">[],
  ) => Promise<BranchCleanupResult[]>;
  /** some may have been kept: each result says so */
  onDone: (results: BranchCleanupResult[]) => void;
}

/**
 * Opens the spent branches, those proven merged already checked. One whose
 * commits are saved nowhere, or whose worktree is in use, cannot be checked.
 */
export function BranchCleanupButton({
  readCleanup,
  onCleanUp,
  onDone,
}: BranchCleanupButtonProps): ReactNode {
  const [visible, setVisible] = useState(false);
  const [read, setRead] = useState<CleanupRead>(noneRead);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  // an answer to an earlier opening must not land in this one
  const opening = useRef(0);

  const open = async (): Promise<void> => {
    opening.current += 1;
    const current = opening.current;
    setVisible(true);
    setRead(noneRead);
    setPicked(new Set());
    try {
      const cleanup = await readCleanup();
      if (opening.current !== current) return;
      setRead({ cleanup, error: null });
      setPicked(
        new Set(
          cleanup.candidates
            .filter(isBranchCleanupSuggested)
            .map(({ name }) => name),
        ),
      );
    } catch (error) {
      if (opening.current !== current) return;
      setRead({ cleanup: null, error: errorToMessage(error) });
    }
  };

  const close = (): void => {
    opening.current += 1;
    setVisible(false);
  };

  const toggle = (name: string, checked: boolean): void => {
    setPicked((current) => {
      const next = new Set(current);
      if (checked) next.add(name);
      else next.delete(name);
      return next;
    });
  };

  const content = ((): ReactNode => {
    if (read.error !== null) {
      return (
        <WarningMessage variant="flat">
          {`Could not read the branches: ${read.error}`}
        </WarningMessage>
      );
    }
    if (read.cleanup === null) {
      return (
        <View
          className="items-center py-l"
          role="status"
          aria-label="Checking what each branch holds"
        >
          <IndeterminateCircularProgress loading expectedDurationMs={1000} />
        </View>
      );
    }
    return (
      <CandidateList cleanup={read.cleanup} picked={picked} onToggle={toggle} />
    );
  })();

  return (
    <>
      <Button
        text="Clean up"
        icon={<BroomRegularIcon />}
        size="sm"
        accent="neutral"
        aria-label="Clean up the finished branches"
        onPress={() => {
          open().catch(() => undefined);
        }}
      />
      <WarningAlertDialog
        expectedDurationMs={1000}
        size="lg"
        visible={visible}
        title="Clean up the finished branches"
        confirmText={
          picked.size === 0
            ? "Delete"
            : `Delete ${pluralOf(picked.size, "branch", "branches")}`
        }
        confirmDisabled={picked.size === 0}
        errorToMessage={errorToMessage}
        content={content}
        onConfirm={async () => {
          const results = await onCleanUp(
            (read.cleanup?.candidates ?? [])
              .filter(({ name }) => picked.has(name))
              .map(({ name, sha }) => ({ name, sha })),
          );
          close();
          onDone(results);
        }}
        onCancel={close}
      >
        Only local branches are deleted, never the remote ones.
      </WarningAlertDialog>
    </>
  );
}

export interface BranchCleanupNoticeProps {
  results: BranchCleanupResult[];
  onRestore: (names: string[]) => Promise<void>;
  onRestored: () => void;
  onDismiss: () => void;
}

/** What a cleanup did: the deleted branches can be brought back, the kept ones say why. */
export function BranchCleanupNotice({
  results,
  onRestore,
  onRestored,
  onDismiss,
}: BranchCleanupNoticeProps): ReactNode {
  const deleted = results.filter(({ error }) => error === null);
  const kept = results.filter(({ error }) => error !== null);
  const worktrees = results.filter(
    ({ removedWorktree }) => removedWorktree !== null,
  ).length;
  return (
    <View className="gap-xs">
      {deleted.length === 0 ? null : (
        <ConfirmationMessage
          dismissIconAriaLabel="Dismiss"
          actions={
            <ActionButton
              expectedDurationMs={100}
              text={deleted.length === 1 ? "Restore it" : "Restore them"}
              size="sm"
              variant="soft"
              errorMessageVariant="flat"
              errorToMessage={errorToMessage}
              onPress={async () => {
                await onRestore(deleted.map(({ name }) => name));
                onRestored();
              }}
            />
          }
          onDismiss={onDismiss}
        >
          {`Deleted ${pluralOf(deleted.length, "branch", "branches")}${
            worktrees === 0 ? "" : ` and ${pluralOf(worktrees, "worktree")}`
          }.${worktrees === 0 ? "" : " Restoring brings back the branches only."}`}
        </ConfirmationMessage>
      )}
      {kept.map(({ name, error }) => (
        <WarningMessage
          key={name}
          dismissIconAriaLabel="Dismiss"
          onDismiss={onDismiss}
        >
          {`Kept ${name}: ${error ?? ""}`}
        </WarningMessage>
      ))}
    </View>
  );
}
