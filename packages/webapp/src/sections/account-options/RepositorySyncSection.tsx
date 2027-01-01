import type {
  AccountOptionsRepositorySyncSummary,
  RepositoryRef,
} from "@reviewflow/modules";
import { ACCOUNT_OPTIONS_DOCS_URL } from "@reviewflow/modules";
import {
  ActionButton,
  Badge,
  Button,
  ExternalLinkText,
  FilterableSelect,
  InfoMessage,
  Text,
  View,
  WarningAlertDialog,
  WarningMessage,
} from "alouette";
import type { ReactNode } from "react";
import { useId, useState } from "react";
import { SettingsSection } from "#/components/settings-section.tsx";
import { errorToMessage } from "#/errorToMessage.ts";
import type { AccountRepository } from "./accountRepository.ts";
import { archivedFlag, toPickableRepositories } from "./accountRepository.ts";
import { formatDateTime } from "./formatDateTime.ts";

const fileName = "reviewflow.json";

const shortSha = (sha: string): string => sha.slice(0, 7);

const repositoryUrl = (
  accountLogin: string,
  repository: RepositoryRef,
): string => `https://github.com/${accountLogin}/${repository.name}`;

interface CommitLinkProps {
  accountLogin: string;
  repository: RepositoryRef;
  sha: string;
}

function CommitLink({
  accountLogin,
  repository,
  sha,
}: CommitLinkProps): ReactNode {
  return (
    <ExternalLinkText
      size="sm"
      href={`${repositoryUrl(accountLogin, repository)}/commit/${sha}`}
      text={shortSha(sha)}
    />
  );
}

interface EnableSyncFormProps {
  repositories: AccountRepository[];
  /** the repository a disabled sync used, picked again by default */
  initialRepositoryId: number | undefined;
  enableText: string;
  onEnable: (repositoryId: number) => Promise<void>;
}

function EnableSyncForm({
  repositories,
  initialRepositoryId,
  enableText,
  onEnable,
}: EnableSyncFormProps): ReactNode {
  const labelId = useId();
  const pickable = toPickableRepositories(repositories);
  const [repositoryId, setRepositoryId] = useState(() =>
    pickable.some(({ id }) => id === initialRepositoryId)
      ? String(initialRepositoryId)
      : "",
  );

  return (
    <View className="gap-sm">
      <Text nativeID={labelId} className="font-body-bold text-sm">
        Repository
      </Text>
      <FilterableSelect
        aria-labelledby={labelId}
        placeholder="Pick a private repository"
        filterPlaceholder="Filter repositories"
        options={pickable.map(({ id, name }) => ({
          label: name,
          value: String(id),
        }))}
        value={repositoryId}
        onValueChange={setRepositoryId}
      />
      <Text className="text-sm text-muted">
        {`Syncing writes the current options to ${fileName}, replacing the file if there is one: its previous content stays in the git history. A public or archived repository is refused.`}
      </Text>
      <View className="flex-row">
        <ActionButton
          expectedDurationMs={1000}
          text={enableText}
          disabledReason={
            repositoryId === "" ? "Pick a repository first" : null
          }
          errorMessageVariant="flat"
          errorToMessage={errorToMessage}
          onPress={() => onEnable(Number(repositoryId))}
        />
      </View>
    </View>
  );
}

interface DivergenceProps {
  accountLogin: string;
  repositorySync: AccountOptionsRepositorySyncSummary;
  divergence: NonNullable<AccountOptionsRepositorySyncSummary["divergence"]>;
  viewerCanEdit: boolean;
  onOverwrite: () => Promise<void>;
}

function Divergence({
  accountLogin,
  repositorySync,
  divergence,
  viewerCanEdit,
  onOverwrite,
}: DivergenceProps): ReactNode {
  const [confirming, setConfirming] = useState(false);
  const { repository } = repositorySync;

  return (
    <View className="gap-sm">
      <WarningMessage variant="flat">
        {`${fileName} diverged from the stored options ${formatDateTime(divergence.at)}: ${divergence.reason}. Saving the options is refused until an owner's push applies or the repository is overwritten.`}
      </WarningMessage>
      {divergence.commitSha ? (
        <View className="flex-row flex-wrap items-center gap-xs">
          <Text className="text-sm text-muted">Diverging commit</Text>
          <CommitLink
            accountLogin={accountLogin}
            repository={repository}
            sha={divergence.commitSha}
          />
        </View>
      ) : null}
      {viewerCanEdit ? (
        <View className="flex-row">
          <Button
            accent="warning"
            text="Overwrite the repository"
            onPress={() => {
              setConfirming(true);
            }}
          />
        </View>
      ) : null}
      <WarningAlertDialog
        expectedDurationMs={1000}
        visible={confirming}
        accent="warning"
        title={`Overwrite ${fileName}?`}
        confirmText="Overwrite"
        errorToMessage={errorToMessage}
        onCancel={() => {
          setConfirming(false);
        }}
        onConfirm={async () => {
          await onOverwrite();
          setConfirming(false);
        }}
      >
        {`The stored options replace ${fileName} in ${repository.name}: what was pushed there stays only in the git history.`}
      </WarningAlertDialog>
    </View>
  );
}

interface SyncStatusProps {
  accountLogin: string;
  repositorySync: AccountOptionsRepositorySyncSummary;
  archived: boolean;
}

function SyncStatus({
  accountLogin,
  repositorySync,
  archived,
}: SyncStatusProps): ReactNode {
  const { repository, commitSha, syncedAt } = repositorySync;

  return (
    <View className="gap-xs">
      <View className="flex-row flex-wrap items-center gap-xs">
        <Text className="text-sm text-muted">Repository</Text>
        <ExternalLinkText
          size="sm"
          href={repositoryUrl(accountLogin, repository)}
          text={repository.name}
        />
        {archived ? (
          <Badge accent="warning" variant="outlined" size="sm">
            {archivedFlag}
          </Badge>
        ) : null}
      </View>
      {commitSha ? (
        <View className="flex-row flex-wrap items-center gap-xs">
          <Text className="text-sm text-muted">{`Last commit of ${fileName}`}</Text>
          <CommitLink
            accountLogin={accountLogin}
            repository={repository}
            sha={commitSha}
          />
        </View>
      ) : null}
      {syncedAt ? (
        <View className="flex-row flex-wrap items-center gap-xs">
          <Text className="text-sm text-muted">Last known in sync</Text>
          <Text className="font-body text-sm">{formatDateTime(syncedAt)}</Text>
        </View>
      ) : null}
      {repositorySync.pending ? (
        <InfoMessage variant="flat">
          {`A write to ${fileName} started and is not confirmed yet: the next save or push settles it.`}
        </InfoMessage>
      ) : null}
    </View>
  );
}

export interface RepositorySyncSectionProps {
  accountLogin: string;
  repositorySync: AccountOptionsRepositorySyncSummary | undefined;
  viewerCanEdit: boolean;
  /** the account's repositories, to pick from */
  repositories: AccountRepository[];
  onSetRepositorySync: (repositoryId: number | null) => Promise<void>;
  onOverwriteRepository: () => Promise<void>;
}

/**
 * The options kept in `reviewflow.json` of a private repository of the
 * account, both ways. The bot checks the repository: its refusal is shown as
 * it comes.
 */
export function RepositorySyncSection({
  accountLogin,
  repositorySync,
  viewerCanEdit,
  repositories,
  onSetRepositorySync,
  onOverwriteRepository,
}: RepositorySyncSectionProps): ReactNode {
  const disabled = repositorySync?.disabled;
  const divergence = disabled ? undefined : repositorySync?.divergence;

  return (
    <SettingsSection title="Repository sync">
      <Text className="text-sm text-muted">
        {`Keeps the options in ${fileName} at the root of a private repository of ${accountLogin}: saving them here commits the file, and a push of an owner to its default branch applies it. `}
        <ExternalLinkText
          size="sm"
          href={ACCOUNT_OPTIONS_DOCS_URL}
          text={`Documentation of ${fileName}`}
        />
      </Text>
      {repositorySync ? (
        <SyncStatus
          accountLogin={accountLogin}
          repositorySync={repositorySync}
          archived={repositories.some(
            ({ id, archived }) =>
              archived && id === repositorySync.repository.id,
          )}
        />
      ) : (
        <Text className="font-body text-sm">Not synced with a repository.</Text>
      )}
      {disabled ? (
        <WarningMessage variant="flat">
          {`The sync stopped ${formatDateTime(disabled.at)}: ${disabled.reason}. ${fileName} is no longer read nor written.`}
        </WarningMessage>
      ) : null}
      {repositorySync && !disabled && repositorySync.writeFailure ? (
        <WarningMessage variant="flat">
          {`GitHub refused to commit ${fileName} ${formatDateTime(repositorySync.writeFailure.at)}: ${repositorySync.writeFailure.reason}. Saving the options here fails as long as GitHub refuses the commits of reviewflow to the default branch of ${repositorySync.repository.name}.`}
        </WarningMessage>
      ) : null}
      {repositorySync && !disabled && repositorySync.readmeFailure ? (
        <WarningMessage variant="flat">
          {`The readme linking the documentation of ${fileName} could not be committed ${formatDateTime(repositorySync.readmeFailure.at)}: ${repositorySync.readmeFailure.reason}. Stop syncing then sync again to retry: the sync works without it.`}
        </WarningMessage>
      ) : null}
      {repositorySync && divergence ? (
        <Divergence
          accountLogin={accountLogin}
          repositorySync={repositorySync}
          divergence={divergence}
          viewerCanEdit={viewerCanEdit}
          onOverwrite={onOverwriteRepository}
        />
      ) : null}
      {viewerCanEdit && (!repositorySync || disabled) ? (
        <EnableSyncForm
          repositories={repositories}
          initialRepositoryId={repositorySync?.repository.id}
          enableText={disabled ? "Sync again" : "Sync with this repository"}
          onEnable={(repositoryId) => onSetRepositorySync(repositoryId)}
        />
      ) : null}
      {viewerCanEdit && repositorySync ? (
        <View className="flex-row">
          <ActionButton
            expectedDurationMs={100}
            accent="neutral"
            text={disabled ? "Remove the sync" : "Stop syncing"}
            errorMessageVariant="flat"
            errorToMessage={errorToMessage}
            onPress={() => onSetRepositorySync(null)}
          />
        </View>
      ) : null}
    </SettingsSection>
  );
}
