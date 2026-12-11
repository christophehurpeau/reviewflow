import type { CommitCoAuthor } from "@reviewflow/core";
import type { RestEndpointMethodTypes } from "../../../../octokit.ts";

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

/**
 * A merge commit is skipped: updating the branch from github creates one in
 * the name of whoever pressed the button, who wrote nothing of the change.
 * A commit linked to no github account is kept unless its email is one the
 * pull request author also commits with.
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

  const coAuthors = new Map<string, CommitCoAuthor>();
  for (const { author, commit } of authoredCommits) {
    const name = commit.author?.name;
    const email = commit.author?.email;
    if (!name || !email) continue;
    const emailKey = toEmailKey(email);
    const account = toLinkedAccount(author);
    if (
      coAuthors.has(emailKey) ||
      pullRequestAuthorEmails.has(emailKey) ||
      checkIsPullRequestAuthor(account) ||
      (account !== null && !checkIsHuman(account))
    ) {
      continue;
    }
    coAuthors.set(emailKey, { name, email });
  }
  return [...coAuthors.values()];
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
