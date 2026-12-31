import type {
  CheckoutBranchDiffResponse,
  CommittedFile,
  DiffFileStat,
} from "@reviewflow/sdk";

export interface CommittableFile {
  file: DiffFileStat;
  /** what committing it takes, a rename's previous path included; null while it is being written */
  committed: CommittedFile[] | null;
}

/** By path, the version of the file that was on screen when it was picked. */
export type PickedVersions = ReadonlyMap<string, string>;

export type PickState = "changedSince" | "picked" | "unpicked";

const versionOf = (committed: CommittedFile[]): string =>
  committed.map(({ fingerprint }) => fingerprint).join("\n");

export const committableFilesOf = ({
  files = [],
  fingerprints = {},
}: Pick<
  CheckoutBranchDiffResponse,
  "files" | "fingerprints"
>): CommittableFile[] =>
  files.map((file) => {
    const paths =
      file.previousPath === null ? [file.path] : [file.previousPath, file.path];
    const committed = paths.flatMap((path) => {
      const fingerprint = fingerprints[path];
      return fingerprint === undefined ? [] : [{ path, fingerprint }];
    });
    return {
      file,
      committed: committed.length === paths.length ? committed : null,
    };
  });

/** A file written again since it was picked is no longer the one that was read. */
export const pickStateOf = (
  { file, committed }: CommittableFile,
  picked: PickedVersions,
): PickState => {
  const version = picked.get(file.path);
  if (version === undefined) return "unpicked";
  return committed !== null && versionOf(committed) === version
    ? "picked"
    : "changedSince";
};

export const withPick = (
  picked: PickedVersions,
  { file, committed }: CommittableFile,
  isPicked: boolean,
): PickedVersions => {
  const next = new Map(picked);
  if (isPicked && committed !== null) next.set(file.path, versionOf(committed));
  else next.delete(file.path);
  return next;
};

export const pickAll = (files: CommittableFile[]): PickedVersions =>
  new Map(
    files.flatMap(({ file, committed }) =>
      committed === null ? [] : [[file.path, versionOf(committed)] as const],
    ),
  );
