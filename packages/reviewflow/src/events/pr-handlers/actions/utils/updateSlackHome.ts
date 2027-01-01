import type { AccountEmbedWithoutType } from "@reviewflow/core";
import type { RepoContext } from "../../../../context/repoContext";
import type { GithubUser } from "../../../../context/slack/TeamSlack.ts";
import type { PullRequestWithDecentData } from "../../utils/PullRequestData";

interface UpdateSlackHomeForPrOptions {
  /** the author and the assignees */
  owners?: boolean;
  requestedReviewers?: boolean;
  requestedTeams?: boolean;
  teamMembers?: AccountEmbedWithoutType[];
  otherUsers?: GithubUser[];
}

/** an issue comment carries the pull request as an issue, without reviewers */
export type SlackHomePullRequest = Pick<
  PullRequestWithDecentData,
  "assignees" | "user"
> &
  Partial<
    Pick<PullRequestWithDecentData, "requested_reviewers" | "requested_teams">
  >;

export function updateSlackHomeForPr(
  repoContext: RepoContext,
  pullRequest: SlackHomePullRequest,
  {
    owners,
    requestedReviewers,
    requestedTeams,
    teamMembers,
    otherUsers = [],
  }: UpdateSlackHomeForPrOptions,
): void {
  if (repoContext.slack) {
    const users = new Map<number, GithubUser>();
    const addUser = (user: GithubUser): void => {
      users.set(Number(user.id), user);
    };
    otherUsers.forEach(addUser);

    if (owners) {
      if (pullRequest.user) addUser(pullRequest.user);
      pullRequest.assignees?.forEach((assignee) => {
        if (!assignee) return;
        addUser(assignee);
      });
    }

    if (requestedReviewers && pullRequest.requested_reviewers) {
      pullRequest.requested_reviewers.forEach((requestedReviewer) => {
        if (!requestedReviewer) return;
        if (!("login" in requestedReviewer)) return;
        addUser(requestedReviewer);
      });
    }

    if (requestedTeams && pullRequest.requested_teams && teamMembers) {
      teamMembers.forEach(addUser);
    }

    users.forEach((user) => {
      repoContext.slack.updateHome(user);
    });
  }
}
