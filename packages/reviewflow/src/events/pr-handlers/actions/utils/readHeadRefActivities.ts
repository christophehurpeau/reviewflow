import type { EventsWithRepository } from "../../../../context/repoContext";
import type { ProbotEvent } from "../../../probot-types";
import type { HeadRefActivity } from "./autoApproveLabelChanges.ts";

/** renovate resets its branch on every update, which ends the pushes to read */
const HEAD_REF_MAX_ACTIVITIES = 100;

/**
 * The activity of a push can be listed after the webhook of that push
 * arrives: a list not ending at the head is read again before being taken as
 * the pushes to the branch.
 */
const DEFAULT_RETRY_DELAYS_MS = [2000, 5000];

const wait = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const listHeadRefActivities = async <Name extends EventsWithRepository>(
  context: ProbotEvent<Name>,
  headRef: string,
): Promise<HeadRefActivity[]> => {
  const { data: activities } = await context.octokit.rest.repos.listActivities(
    context.repo({
      ref: `refs/heads/${headRef}`,
      per_page: HEAD_REF_MAX_ACTIVITIES,
    }),
  );
  return activities.map((activity) => ({
    activityType: activity.activity_type,
    actor: activity.actor
      ? {
          id: Number(activity.actor.id),
          login: activity.actor.login,
          type: activity.actor.type,
        }
      : null,
    after: activity.after,
  }));
};

interface ReadHeadRefActivitiesOptions {
  headRef: string;
  headSha: string;
  retryDelaysMs?: number[];
}

/** the pushes to the branch, newest first */
export const readHeadRefActivities = async <Name extends EventsWithRepository>(
  context: ProbotEvent<Name>,
  {
    headRef,
    headSha,
    retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  }: ReadHeadRefActivitiesOptions,
): Promise<HeadRefActivity[]> => {
  let activities = await listHeadRefActivities(context, headRef);
  for (const delayMs of retryDelaysMs) {
    if (activities[0]?.after === headSha) break;
    await wait(delayMs);
    activities = await listHeadRefActivities(context, headRef);
  }
  return activities;
};
