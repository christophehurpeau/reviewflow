import type {
  AccountInfo,
  CommitCoAuthor,
  ReviewflowPr,
} from "@reviewflow/core";
import type { RepoContext } from "../../../../context/repoContext.ts";
import type { RestEndpointMethodTypes } from "../../../../octokit.ts";
import { checkIfIsHuman } from "./mergeBy.ts";

type PullRequestCommit =
  RestEndpointMethodTypes["pulls"]["listCommits"]["response"]["data"][number];

interface GithubAccount {
  id: number | bigint;
  login: string;
  type?: string;
}

interface FindCommitCoAuthorsOptions {
  commits: PullRequestCommit[];
  /** the squash commit's author: github writes it in the author's name */
  pullRequestAuthor: { id: number | bigint } | null | undefined;
  checkIsHuman: (account: GithubAccount) => boolean;
}

const toEmailKey = (email: string): string => email.trim().toLowerCase();

/** github answers an empty object for a commit linked to no account */
const toLinkedAccount = (
  author: PullRequestCommit["author"],
): GithubAccount | null => {
  if (!author || typeof author.login !== "string") return null;
  return { id: author.id, login: author.login, type: author.type };
};

const coAuthorTrailerKey = "co-authored-by:";

const parseCoAuthorTrailer = (line: string): CommitCoAuthor | undefined => {
  if (!line.toLowerCase().startsWith(coAuthorTrailerKey)) return undefined;
  const value = line.slice(coAuthorTrailerKey.length);
  const emailStart = value.lastIndexOf("<");
  const emailEnd = value.lastIndexOf(">");
  if (emailStart === -1 || emailEnd < emailStart) return undefined;
  const name = value.slice(0, emailStart).trim();
  const email = value.slice(emailStart + 1, emailEnd).trim();
  return name && email ? { name, email } : undefined;
};

const readCoAuthorTrailers = (message: string): CommitCoAuthor[] =>
  message.split("\n").flatMap((line) => parseCoAuthorTrailer(line) ?? []);

const dedupeByEmail = (
  coAuthors: readonly CommitCoAuthor[],
  excludedEmailKeys: ReadonlySet<string> = new Set(),
): CommitCoAuthor[] => {
  const byEmail = new Map<string, CommitCoAuthor>();
  for (const coAuthor of coAuthors) {
    const emailKey = toEmailKey(coAuthor.email);
    if (!byEmail.has(emailKey) && !excludedEmailKeys.has(emailKey)) {
      byEmail.set(emailKey, coAuthor);
    }
  }
  return [...byEmail.values()];
};

/**
 * In commit order: each commit's author, then the co-authors its message
 * credits, as github's default squash message does. A merge commit is
 * skipped: updating the branch from github creates one in the name of whoever
 * pressed the button, who wrote nothing of the change. A commit linked to no
 * github account is kept unless its email is one the pull request author also
 * commits with.
 */
export const findCommitCoAuthors = ({
  commits,
  pullRequestAuthor,
  checkIsHuman,
}: FindCommitCoAuthorsOptions): CommitCoAuthor[] => {
  const authoredCommits = commits.filter(({ parents }) => parents.length <= 1);
  const pullRequestAuthorId =
    pullRequestAuthor == null ? undefined : Number(pullRequestAuthor.id);
  const checkIsPullRequestAuthor = (account: GithubAccount | null): boolean =>
    account !== null && Number(account.id) === pullRequestAuthorId;

  const pullRequestAuthorEmails = new Set<string>();
  for (const { author, commit } of authoredCommits) {
    const email = commit.author?.email;
    if (email && checkIsPullRequestAuthor(toLinkedAccount(author))) {
      pullRequestAuthorEmails.add(toEmailKey(email));
    }
  }

  const coAuthors: CommitCoAuthor[] = [];
  for (const { author, commit } of authoredCommits) {
    const name = commit.author?.name;
    const email = commit.author?.email;
    const account = toLinkedAccount(author);
    if (
      name &&
      email &&
      !checkIsPullRequestAuthor(account) &&
      (account === null || checkIsHuman(account))
    ) {
      coAuthors.push({ name, email });
    }
    coAuthors.push(...readCoAuthorTrailers(commit.message));
  }
  return dedupeByEmail(coAuthors, pullRequestAuthorEmails);
};

/** github links this address to the account whatever the emails it keeps private */
const toNoreplyCoAuthor = ({ id, login }: AccountInfo): CommitCoAuthor => ({
  name: login,
  email: `${id}+${login}@users.noreply.github.com`,
});

interface GetSquashCoAuthorsOptions {
  repoContext: RepoContext;
  pullRequestAuthor: GithubAccount | null | undefined;
  reviewflowPr: ReviewflowPr;
}

/**
 * The commit co-authors, and on a bot pull request its human approvers: the
 * bot wrote the change, the approver took responsibility for it.
 */
export const getSquashCoAuthors = ({
  repoContext,
  pullRequestAuthor,
  reviewflowPr,
}: GetSquashCoAuthorsOptions): CommitCoAuthor[] => {
  const commitCoAuthors = reviewflowPr.commitCoAuthors ?? [];
  if (!pullRequestAuthor || checkIfIsHuman(repoContext, pullRequestAuthor)) {
    return commitCoAuthors;
  }
  return dedupeByEmail([
    ...commitCoAuthors,
    ...reviewflowPr.reviews.approved
      .filter((approver) => checkIfIsHuman(repoContext, approver))
      .map(toNoreplyCoAuthor),
  ]);
};

export const formatCoAuthorTrailers = (
  coAuthors: readonly CommitCoAuthor[] | undefined,
): string =>
  (coAuthors ?? [])
    .map(({ name, email }) => `Co-authored-by: ${name} <${email}>`)
    .join("\n");

export const checkIfSameCoAuthors = (
  a: readonly CommitCoAuthor[] | undefined,
  b: readonly CommitCoAuthor[],
): boolean =>
  (a ?? []).length === b.length &&
  b.every(
    (coAuthor, index) =>
      a![index]!.name === coAuthor.name && a![index]!.email === coAuthor.email,
  );
