import type {
  CheckoutBranchDiffResponse,
  CommitFilesRequest,
  CommitFilesResponse,
  DiffFileStat,
} from "@reviewflow/sdk";
import { pluralOf } from "@reviewflow/sdk";
import {
  ActionButton,
  Box,
  Button,
  Checkbox,
  ConfirmationMessage,
  DecisionBar,
  ScrollView,
  SectionTitle,
  Text,
  TextArea,
  View,
} from "alouette";
import { GitCommitRegularIcon } from "alouette-icons/phosphor-icons/GitCommit";
import type { ReactNode } from "react";
import type {
  CommittableFile,
  PickState,
  PickedVersions,
} from "../services/commitSelection.ts";
import {
  committableFilesOf,
  pickAll,
  pickStateOf,
  withPick,
} from "../services/commitSelection.ts";
import { errorToMessage } from "../services/errorToMessage.ts";

export interface CommitDraft {
  open: boolean;
  message: string;
  picked: PickedVersions;
  /** the last commit made from here, until it is dismissed */
  committedSha: string | null;
}

export const emptyCommitDraft: CommitDraft = {
  open: false,
  message: "",
  picked: new Map(),
  committedSha: null,
};

const describeChange = ({
  status,
  previousPath,
  additions,
  deletions,
}: DiffFileStat): string => {
  const counts =
    additions === null || deletions === null
      ? null
      : `+${String(additions)} \u2212${String(deletions)}`;
  return [
    status === "modified" ? null : status,
    previousPath === null ? null : `from ${previousPath}`,
    counts,
  ]
    .filter((part) => part !== null)
    .join(" · ");
};

interface FileRowProps {
  committable: CommittableFile;
  state: PickState;
  onPick: (picked: boolean) => void;
}

function FileRow({ committable, state, onPick }: FileRowProps): ReactNode {
  const { file, committed } = committable;
  const note = ((): string => {
    if (committed === null) return "being written: read the checkout again";
    if (state === "changedSince") {
      return "changed since you checked it: read it again";
    }
    return describeChange(file);
  })();
  return (
    <View className="flex-row flex-wrap items-center gap-x-sm">
      <Checkbox
        label={file.path}
        checked={state === "picked"}
        disabled={committed === null}
        onValueChange={onPick}
      />
      <Text
        className={state === "changedSince" ? "text-xs" : "text-xs text-muted"}
      >
        {note}
      </Text>
    </View>
  );
}

const missingOf = (pickedCount: number, message: string): string | null => {
  if (pickedCount === 0) return "Check the files to commit";
  return message.trim() === "" ? "Write a message" : null;
};

export interface CommitFilesPanelProps {
  /** the uncommitted diff on screen */
  diff: CheckoutBranchDiffResponse;
  draft: CommitDraft;
  onDraftChange: (draft: CommitDraft) => void;
  onCommit: (request: CommitFilesRequest) => Promise<CommitFilesResponse>;
}

/**
 * Commits some of the uncommitted files, whatever else is staged. A checked
 * file is the version that was on screen: one written again since, by an agent
 * for example, is unchecked and says so.
 */
export function CommitFilesPanel({
  diff,
  draft,
  onDraftChange,
  onCommit,
}: CommitFilesPanelProps): ReactNode {
  const { open, message, picked, committedSha } = draft;
  const files = committableFilesOf(diff);
  const pickedFiles = files.filter(
    (file) => pickStateOf(file, picked) === "picked",
  );
  const pickable = files.filter(({ committed }) => committed !== null);

  if (!open) {
    return (
      <View className="gap-sm">
        {committedSha === null ? null : (
          <ConfirmationMessage
            dismissIconAriaLabel="Dismiss"
            onDismiss={() => {
              onDraftChange({ ...draft, committedSha: null });
            }}
          >
            {`Committed ${committedSha.slice(0, 7)}.`}
          </ConfirmationMessage>
        )}
        {files.length === 0 ? null : (
          <View className="flex-row">
            <Button
              text="Commit files"
              icon={<GitCommitRegularIcon />}
              size="sm"
              onPress={() => {
                onDraftChange({ ...draft, open: true, committedSha: null });
              }}
            />
          </View>
        )}
      </View>
    );
  }

  return (
    <Box
      role="region"
      aria-label="Commit files"
      className="surface surface-sm gap-m"
    >
      <View className="flex-row flex-wrap items-center justify-between gap-xs">
        <SectionTitle icon={<GitCommitRegularIcon />}>
          {diff.branch === null
            ? "Commit on a detached HEAD"
            : `Commit to ${diff.branch}`}
        </SectionTitle>
        <Button
          text={
            pickedFiles.length === pickable.length ? "Uncheck all" : "Check all"
          }
          size="sm"
          accent="neutral"
          variant="soft"
          onPress={() => {
            onDraftChange({
              ...draft,
              picked:
                pickedFiles.length === pickable.length
                  ? new Map()
                  : pickAll(files),
            });
          }}
        />
      </View>
      <ScrollView className="max-h-[280px]" contentContainerClassName="gap-xxs">
        {files.map((committable) => (
          <FileRow
            key={committable.file.path}
            committable={committable}
            state={pickStateOf(committable, picked)}
            onPick={(isPicked) => {
              onDraftChange({
                ...draft,
                picked: withPick(picked, committable, isPicked),
              });
            }}
          />
        ))}
      </ScrollView>
      <TextArea
        aria-label="Commit message"
        placeholder="feat: what these files change"
        value={message}
        onChangeText={(next) => {
          onDraftChange({ ...draft, message: next });
        }}
      />
      <DecisionBar
        dismissText="Close"
        primary={
          <ActionButton
            expectedDurationMs={1000}
            text={
              pickedFiles.length === 0
                ? "Commit"
                : `Commit ${pluralOf(pickedFiles.length, "file")}`
            }
            disabledReason={missingOf(pickedFiles.length, message)}
            errorMessageVariant="flat"
            errorToMessage={errorToMessage}
            onPress={async () => {
              const { sha } = await onCommit({
                message,
                headSha: diff.headSha,
                branch: diff.branch,
                files: pickedFiles.flatMap(({ committed }) => committed ?? []),
              });
              onDraftChange({ ...emptyCommitDraft, committedSha: sha });
            }}
          />
        }
        onDismiss={() => {
          onDraftChange({ ...draft, open: false });
        }}
      />
    </Box>
  );
}
