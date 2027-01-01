import type {
  MongoStores,
  Org,
  OrgMember,
  ReviewflowPr,
} from "@reviewflow/core";
import {
  buildPrBucketQuery,
  defaultPrAccountOptions,
  toPrAccountOptions,
} from "@reviewflow/core";
import type { PrBucket } from "@reviewflow/modules";
import type { KnownBlock } from "@slack/web-api";
import { WebClient } from "@slack/web-api";
import type { Probot } from "probot";
import type { OctokitRestCompat } from "../octokit.ts";
import { orgSettingsUrl } from "../webappUrl.ts";
import {
  allocateRowBudget,
  buildBlocksForDataFromGithubAndMongo,
  buildBlocksForDataFromMongo,
  excludeGithubPrsInMongoResults,
  maxHomeBlocks,
} from "./homeHelpers.ts";
import { createLink } from "./utils.ts";

/** github allows 30 searches a minute to an installation, and 9s goes over */
const updateIntervalMs = 10_000;

interface QueueItem {
  octokitRest: OctokitRestCompat;
  slackClient: WebClient;
  member: OrgMember;
}

/** the updates of one org: they wait for each other, never for another org's */
interface OrgQueue {
  items: QueueItem[];
  keys: Set<string>;
  interval: ReturnType<typeof setInterval>;
}

// helpers are in src/slack/homeHelpers.ts

export const createSlackHomeWorker = (
  mongoStores: MongoStores,
  log: Probot["log"],
) => {
  const updateMember = async (
    octokitRest: OctokitRestCompat,
    slackClient: WebClient,
    queuedMember: OrgMember,
  ): Promise<void> => {
    // removed, linked to another slack user or moved to other teams meanwhile
    const member = await mongoStores.orgMembers.findOne({
      "org.id": queuedMember.org.id,
      "user.id": queuedMember.user.id,
    });
    if (!member?.slack?.id) return;

    const storedOptions = await mongoStores.accountOptions.findByKey(
      member.org.id,
    );
    const accountOptions = storedOptions
      ? toPrAccountOptions(storedOptions.options)
      : defaultPrAccountOptions;
    const viewer = {
      id: member.user.id,
      login: member.user.login,
      // older org member documents were stored without any team
      teamIds:
        (member.teams as typeof member.teams | undefined)?.map(
          ({ id }) => id,
        ) ?? [],
    };

    const findPrsInBucket = (bucket: PrBucket): Promise<ReviewflowPr[]> => {
      const { criteria, sort } = buildPrBucketQuery(bucket, {
        userId: member.user.id,
        accounts: [{ accountId: member.org.id, teams: member.teams }],
      });
      return mongoStores.prs.findAll(criteria, sort);
    };

    /* search limit: 30 requests per minute = 7 update/min max */
    const [
      prsWithRequestedReviewsFromGithub,
      prsWithRequestedReviewsFromMongo,
      prsWithReRequestedReviews,
      prsToMerge,
      prsWithRequestedChanges,
      prsInDraft,
      openedPrsWithNoActionPlanned,
      myOpenedPrsWaitingForRequestedReview,
    ] = await Promise.all([
      //prsWithRequestedReviewsFromGithub
      octokitRest.search
        .issuesAndPullRequests({
          q: `is:pr user:${member.org.login} is:open review-requested:${member.user.login} draft:false`,
          sort: "created",
          order: "desc",
        })
        .catch((error: unknown) => {
          log.error(
            {
              error,
            },
            `Error searching PRs: ${(error as any)?.message}`,
          );
          return undefined;
        }),
      //prsWithRequestedReviewsFromMongo
      findPrsInBucket("requested-reviews"),
      //prsWithReRequestedReviews
      findPrsInBucket("re-requested-reviews"),
      //prsToMerge
      findPrsInBucket("ready-to-merge"),
      //prsWithRequestedChanges
      findPrsInBucket("changes-requested"),
      //prsInDraft
      findPrsInBucket("drafts"),
      //openedPrsWithNoActionPlanned
      findPrsInBucket("opened-missing-review-request"),
      //myOpenedPrsWaitingForRequestedReview
      findPrsInBucket("waiting-for-review"),
    ]);

    const requestedReviewsFromGithub = excludeGithubPrsInMongoResults(
      prsWithRequestedReviewsFromGithub?.data.items ?? [],
      prsWithReRequestedReviews,
    );
    const githubSearchFailed = !prsWithRequestedReviewsFromGithub;

    const hasPrsInProgress =
      prsInDraft.length > 0 ||
      openedPrsWithNoActionPlanned.length > 0 ||
      myOpenedPrsWaitingForRequestedReview.length > 0;

    const baseBlocks: KnownBlock[] = [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `Configure your ${process.env.REVIEWFLOW_NAME} settings ${createLink(
            orgSettingsUrl(member.org.login),
            "here",
          )}.`,
        },
      },
      {
        type: "header",
        text: {
          type: "plain_text",
          text: "PRs requesting your attention",
        },
      },
    ];

    // a github failure still spends a title, a divider and its error line
    const blocksOutsideSections =
      baseBlocks.length +
      (hasPrsInProgress ? 1 : 0) +
      (githubSearchFailed ? 3 : 0);

    const [
      reRequestedReviewsLimit,
      requestedReviewsLimit,
      readyToMergeLimit,
      changesRequestedLimit,
      missingReviewRequestLimit,
      draftsLimit,
      waitingForReviewLimit,
    ] = allocateRowBudget(
      [
        prsWithReRequestedReviews.length,
        requestedReviewsFromGithub.length,
        prsToMerge.length,
        prsWithRequestedChanges.length,
        openedPrsWithNoActionPlanned.length,
        prsInDraft.length,
        myOpenedPrsWaitingForRequestedReview.length,
      ],
      maxHomeBlocks - blocksOutsideSections,
    );

    let blocks: KnownBlock[] = [
      ...baseBlocks,
      // above the requested reviews: a review asked again is one the member has
      // already been through, so it comes before the ones they have not seen
      ...buildBlocksForDataFromMongo({
        viewer,
        accountOptions,
        title: ":eyeglasses: Re-Requested reviews",
        results: prsWithReRequestedReviews,
        limit: reRequestedReviewsLimit,
        // the review is under way there, so there is nothing left to start
        rowOptions: { showReRequests: false, reviewRequestVerb: "requested" },
      }),
      ...buildBlocksForDataFromGithubAndMongo({
        viewer,
        accountOptions,
        title: ":eyes: Requested reviews",
        response: prsWithRequestedReviewsFromGithub,
        mongoResults: prsWithRequestedReviewsFromMongo,
        // the section above already renders them, and they are tracked
        excludedResults: prsWithReRequestedReviews,
        limit: requestedReviewsLimit,
        rowOptions: { reviewRequestVerb: "requested", showStartReview: true },
        // reviewflow writes a document only once it has handled an event for
        // the pull request, never for an ignored repo, and prunes it after 12
        // months: the github search reaches those, mongo does not
        onUntrackedPr: (untrackedPr) => {
          log.error(
            {
              orgLogin: member.org.login,
              memberLogin: member.user.login,
              repoFullName: untrackedPr.repoFullName,
              prNumber: untrackedPr.number,
              prUrl: untrackedPr.url,
            },
            "Pull request requesting a review is not tracked by reviewflow",
          );
        },
      }),
      ...buildBlocksForDataFromMongo({
        viewer,
        accountOptions,
        title: ":white_check_mark: Ready to merge",
        results: prsToMerge,
        limit: readyToMergeLimit,
        rowOptions: { reviewRequestVerb: "requested" },
      }),
      ...buildBlocksForDataFromMongo({
        viewer,
        accountOptions,
        title: ":x: Changes requested",
        results: prsWithRequestedChanges,
        limit: changesRequestedLimit,
        rowOptions: { showPassedChecks: false, reviewRequestVerb: "requested" },
      }),
    ];

    if (hasPrsInProgress) {
      blocks = [
        ...blocks,
        {
          type: "header",
          text: {
            type: "plain_text",
            text: "Your PRs in progress",
          },
        },
        ...buildBlocksForDataFromMongo({
          viewer,
          accountOptions,
          title: ":warning: Missing request for review",
          results: openedPrsWithNoActionPlanned,
          limit: missingReviewRequestLimit,
        }),
        ...buildBlocksForDataFromMongo({
          viewer,
          accountOptions,
          title: ":construction: Drafts",
          results: prsInDraft,
          limit: draftsLimit,
          rowOptions: { showDraft: false, showPassedChecks: false },
        }),
        ...buildBlocksForDataFromMongo({
          viewer,
          accountOptions,
          title: ":clock1: Waiting for review",
          results: myOpenedPrsWaitingForRequestedReview,
          limit: waitingForReviewLimit,
        }),
      ];
    }

    // a github outage is worth reading even when nothing else is on the home
    if (blocks.length === baseBlocks.length) {
      blocks = [
        ...blocks,
        {
          type: "section",
          text: {
            type: "mrkdwn",
            text: ":tada: It looks like you don't have any PR to review!",
          },
        },
      ];
    }

    if (blocks.length > maxHomeBlocks) {
      log.error(
        {
          memberLogin: member.user.login,
          orgLogin: member.org.login,
          blocksLength: blocks.length,
        },
        "Slack home exceeded the block limit, truncating",
      );
      blocks = blocks.slice(0, maxHomeBlocks);
    }

    slackClient.views
      .publish({
        user_id: member.slack.id,
        view: {
          type: "home",
          blocks,
        },
      })
      .catch((error: unknown) => {
        log.error(
          {
            error,
            memberLogin: member.user.login,
            orgLogin: member.org.login,
            blocksLength: blocks.length,
            blocks,
          },
          `Error updating home: ${(error as any)?.message}`,
        );
      });
  };

  const orgQueues = new Map<number, OrgQueue>();

  const createOrgQueue = (orgId: number): OrgQueue => {
    let lastKey: string | undefined;
    const queue: OrgQueue = {
      items: [],
      keys: new Set(),
      interval: setInterval(() => {
        const item = queue.items.shift();
        if (!item) {
          clearInterval(queue.interval);
          orgQueues.delete(orgId);
          return;
        }

        const { octokitRest, slackClient, member } = item;
        const key = String(member.slack?.id);
        queue.keys.delete(key);

        if (key === lastKey) {
          // delay if retriggered
          // oxlint-disable-next-line no-use-before-define
          scheduleUpdateMember(octokitRest, slackClient, member);
          lastKey = undefined;
          return;
        }
        lastKey = key;
        // an unhandled rejection here would take the whole process down
        updateMember(octokitRest, slackClient, member).catch(
          (error: unknown) => {
            log.error(
              {
                error,
                memberLogin: member.user.login,
                orgLogin: member.org.login,
              },
              `Error updating slack home: ${(error as any)?.message}`,
            );
          },
        );
      }, updateIntervalMs),
    };
    orgQueues.set(orgId, queue);
    return queue;
  };

  const scheduleUpdateMember = (
    octokitRest: OctokitRestCompat,
    slackClient: WebClient,
    member: OrgMember,
  ): void => {
    const key = member.slack?.id;
    if (!key) return;

    const orgId = member.org.id;
    const queue = orgQueues.get(orgId) ?? createOrgQueue(orgId);
    if (queue.keys.has(key)) return;
    queue.keys.add(key);
    queue.items.push({ octokitRest, slackClient, member });
  };

  const createSlackClient = async (
    org: Org,
  ): Promise<WebClient | undefined> => {
    if (org.slackToken) return new WebClient(org.slackToken);
    if (!org.slackTeamId) return undefined;
    const slackTeam = await mongoStores.slackTeams.findByKey(org.slackTeamId);
    if (!slackTeam?.botAccessToken) return undefined;
    return new WebClient(slackTeam.botAccessToken);
  };

  const scheduleUpdateOrg = async (
    octokitRest: OctokitRestCompat,
    org: Org,
  ): Promise<void> => {
    const [slackClient, cursor] = await Promise.all([
      createSlackClient(org),
      // the slack client and the octokit are this org's, so a member of another
      // org scheduled here would be published through the wrong bot token
      mongoStores.orgMembers.cursor({ "org.id": org._id }),
    ]);

    if (!slackClient) return;

    cursor.forEach((member) => {
      scheduleUpdateMember(octokitRest, slackClient, member);
    });
  };

  const scheduleUpdateAllOrgs = async (
    auth: (installationId: number) => Promise<OctokitRestCompat>,
  ): Promise<void> => {
    const cursor = await mongoStores.orgs.cursor();
    cursor.forEach(async (org) => {
      if (!(org.slackToken || org.slackTeamId) || !org.installationId) return;
      if (org.status !== "active") return;
      const github = await auth(org.installationId);
      await scheduleUpdateOrg(github, org);
    });
  };

  return {
    scheduleUpdateMember,
    scheduleUpdateOrg,
    scheduleUpdateAllOrgs,
    // exposed for testing
    updateMember,
  };
};
