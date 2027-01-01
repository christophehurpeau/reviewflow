import type {
  AccountOptions,
  LabelRole,
  MergeBy,
  MessageCategory,
  NotificationDoneReason,
  NotificationStatus,
  OpenPullRequestsIn,
  PrMergeable,
  RepositoryRef,
  ReviewProgress,
} from "@reviewflow/modules";
import type { MongoBaseModel } from "liwi-mongo";
import {
  MongoConnection,
  MongoStore,
  createMongoSubscribeStore,
} from "liwi-mongo";
import type { AccountInfo } from "./models/AccountInfo.ts";
import type { BasicUser } from "./models/BasicUser.ts";
import type { ChecksAndStatuses } from "./models/ChecksAndStatuses.ts";
import type { RepositorySettings } from "./models/RepositorySettings.ts";
import type { ReviewersGroupedByState } from "./models/ReviewersGroupedByState.ts";
import type { ReviewflowStatus } from "./models/ReviewflowStatus.ts";
import type { SlackMessage } from "./models/SlackMessage.ts";
import {
  legacyCycleTimesIndexName,
  mergedPrFactsIndex,
  mergedPrsFilter,
  prStatsIndexes,
  reviewsByDateIndex,
} from "./prs/prStatsIndexes.ts";

// export interface PrEventsModel extends MongoModel {
//   owner: string;
//   repo: string;
//   prId: string;
//   prNumber: string;
//   event: string;
// }

export type AccountType = "Organization" | "User";

export interface AccountEmbed {
  id: number;
  login: string;
  type: AccountType;
}

interface PrEmbed {
  // id: number;
  number: number;
}

export type AccountEmbedWithoutType = Omit<AccountEmbed, "type">;

export interface UserDmSettings extends MongoBaseModel {
  userId: number;
  orgId: number;
  settings: Record<MessageCategory, boolean>;
  silentTeams?: OrgTeamEmbed[];
  /** the webapp's notifications: a category left out takes the account's default */
  feedSettings?: Partial<Record<MessageCategory, boolean>>;
  feedSilentTeamIds?: OrgTeam["_id"][];
}

/**
 * Set by the instance admin only, never by the bot: no sync payload may carry
 * it. One switch for the whole paid bundle (live updates in the webapp and the
 * read API); per-feature keys can join `enabled` later.
 */
export interface PaidFeatures {
  enabled?: boolean;
  changedBy?: { id: number; login: string; at: Date };
}

export type InstallationStatus = "active" | "deleted" | "suspended";

interface BaseAccount extends MongoBaseModel<number> {
  login: string;
  installationId?: number;
  /** absent = not enabled */
  paidFeatures?: PaidFeatures;
}

export interface User extends BaseAccount {
  type: string;
  /** of the installation on the personal account, absent when never changed */
  status?: InstallationStatus;
  /**
   * The user's choice in every org where they have not chosen otherwise
   * (`OrgMember.mergeBy`), and on personal repositories. Absent = not chosen:
   * see `resolveMergeBy`.
   */
  mergeBy?: MergeBy;
  /** where the webapp opens a pull request; absent = not chosen */
  openPullRequestsIn?: OpenPullRequestsIn;
}

export interface OrgConfig {
  canUseExternalSlack?: boolean;
  /** set by a github owner of the org; absent = not allowed */
  allowPersonalTokens?: boolean;
  allowPersonalTokensChangedBy?: { id: number; login: string; at: Date };
  /** set by a github owner of the org, for members who chose nothing */
  mergeBy?: MergeBy;
  mergeByChangedBy?: { id: number; login: string; at: Date };
}

export interface Org extends BaseAccount {
  slackTeamId?: string;
  /** @deprecated */
  slackToken?: string;
  config: OrgConfig;
  status: InstallationStatus;
}

export interface Repository extends MongoBaseModel<number> {
  account: AccountEmbed;
  fullName: string;
  emoji: string;
  settings: RepositorySettings;
  /** archived on github: kept, without its open pull requests */
  archived?: boolean;
  /**
   * the id of the label the bot last synced for each role of the account's
   * labels: a role's label renamed meanwhile is found again by it
   */
  labelRoles?: Partial<Record<LabelRole, number>>;
}

interface RepoEmbed {
  id: Repository["_id"];
  name: Repository["fullName"];
}

export interface Label extends MongoBaseModel<number> {
  account: AccountEmbed;
  repo: RepoEmbed;
  name: string;
  color: string;
  description?: string | null;
}

/** color and description are absent on documents written before they were embedded */
export interface LabelEmbed {
  id: Label["_id"];
  name: Label["name"];
  color?: Label["color"];
  description?: Label["description"];
}

export interface OrgTeam extends MongoBaseModel<number> {
  org: AccountEmbedWithoutType;
  name: string;
  slug: string;
  description: string | null;
  /** GitHub shows a `secret` team to its members and the owners only */
  privacy?: string;
}

export interface OrgTeamEmbed {
  id: OrgTeam["_id"];
  name: OrgTeam["name"];
  slug: OrgTeam["slug"];
}

interface OrgMemberSlack {
  id: string;
  email?: string;
  accessToken?: string;
  scope?: string[];
  teamId?: string;
  /** slack refused `accessToken`; cleared when the user signs in again */
  tokenRevokedAt?: Date;
}

export interface OrgMember extends MongoBaseModel {
  org: AccountEmbedWithoutType;
  user: AccountEmbedWithoutType;
  slack?: OrgMemberSlack;
  teams: OrgTeamEmbed[];
  /** the member's choice in this org, over their `User.mergeBy` */
  mergeBy?: MergeBy;
}

export interface SlackTeam extends MongoBaseModel {
  /** slack app installed (should be the same everywhere, but could be useful later) */
  appId: string;
  installerUserId: string;
  botUserId: string;
  botAccessToken?: string;
  scope?: string[];
  teamName?: string;
}

export interface SlackTeamInstallation extends SlackTeam {
  teamId: SlackTeam["_id"];
}

export type SlackMessageType =
  | "commit-comment"
  | "issue-comment"
  | "pr-checksAndStatuses"
  | "pr-merge-conflicts"
  | "review-comment"
  | "review-requested"
  | "review-submitted";

export interface SlackSentMessage extends MongoBaseModel {
  type: SlackMessageType;
  typeId: number | string;
  /** optional message id to create unique message with type + typeId + messageId */
  messageId?: number | string;
  account: AccountEmbed;
  message: SlackMessage;
  reactions?: string[];
  isMarkedAsDone?: boolean;
  /**
   * `message.text` with and without the link asking the review again. Only on
   * the messages that may carry it: a request for changes sent to the author
   * or an assignee.
   */
  reRequestReviewTexts?: { withLink: string; withoutLink: string };
  sentTo: {
    user: AccountInfo;
    channel: string;
    ts: string;
  }[];
}

interface NotificationPrEmbed extends PrEmbed {
  /** absent in a repository reviewflow ignores, whose pull requests are not stored */
  id?: ReviewflowPr["_id"];
  title: ReviewflowPr["title"];
}

/** the message last sent for a notification, as it was before any strike */
export interface NotificationSlackMessage {
  channel: string;
  ts: string;
  message: SlackMessage;
}

/**
 * One thing asked from one person. Its status follows the state of the pull
 * request, see `applyReviewRequests` in the bot; the slack message only
 * reflects it. Removed by a ttl index some time after `doneAt`.
 */
export interface Notification extends MongoBaseModel {
  type: "review-requested";
  category: MessageCategory;
  account: AccountEmbed;
  repo: RepoEmbed;
  pr: NotificationPrEmbed;
  recipient: AccountInfo;
  /** absent when reviewflow did not see the request being made */
  requestedBy?: Pick<AccountInfo, "id" | "login">;
  /** the recipient's teams the request is for, empty when asked by name */
  teamIds: OrgTeam["_id"][];
  /** the recipient's, see `getReviewProgress`; absent = stored before it was written */
  reviewProgress?: ReviewProgress;
  /** asked by name and through none of their teams; absent as above */
  canDecline?: boolean;
  status: NotificationStatus;
  /** last time it became something to do */
  notifiedAt: Date;
  /** both absent while there is something to do */
  doneAt?: Date;
  doneReason?: NotificationDoneReason;
  slack?: NotificationSlackMessage;
}

export type ReviewState =
  | "approved"
  | "changesRequested"
  | "none"
  | "requested";

interface ReviewflowPrChangesInformation {
  changedFiles: number;
  additions: number;
  deletions: number;
  /** absent on documents written before it was stored */
  commits?: number;
}

export interface UnresolvedReviewThread {
  rootCommentId: number;
  /** the root comment `html_url` (`#discussion_r…`) */
  url: string;
  path: string;
  authorLogin: string | null;
  /** review the root comment was submitted with */
  reviewId: number | null;
}

export interface CommitCoAuthor {
  name: string;
  email: string;
}

export interface ReviewflowPr extends MongoBaseModel {
  account: AccountEmbed;
  repo: RepoEmbed;
  pr: PrEmbed;
  commentId: number;
  headSha?: string;
  headRef?: string;
  baseRef?: string;
  /** base branch tip from the last `pull_request` payload, not refreshed on a push to the base */
  baseSha?: string;
  /**
   * `owner/repo` of the head branch (a fork for fork PRs); `null` when the
   * head repository was deleted, absent = unknown.
   */
  headRepoFullName?: string | null;
  title: string;
  isDraft: boolean;
  isClosed: boolean;
  /** absent = unknown, not `false` */
  isMerged?: boolean;
  /** absent = unknown, not `none` */
  reviewState?: ReviewState;
  /** from the last `pull_request` payload; `unknown` again when the base branch moves */
  mergeable?: PrMergeable;
  /**
   * Open review threads, by their root comment. Absent = not read yet, which
   * is not the same as none. No comment text is stored.
   */
  unresolvedThreads?: UnresolvedReviewThread[];
  changesInformation?: ReviewflowPrChangesInformation;
  lastLintStatusesCommit?: string;
  lintStatuses?: ReviewflowStatus[];
  lastFlowStatusCommit?: string;
  flowStatus?: ReviewflowStatus["status"];
  checksConclusion?: ChecksAndStatuses["checksConclusionRecord"];
  statusesConclusion?: ChecksAndStatuses["statusesConclusionRecord"];
  reviews: ReviewersGroupedByState;
  /**
   * The slack messages of the requests for changes that may carry the link
   * asking the review again, and whether they do: compared with
   * `getReviewersToAskAgain` after each event, so that slack is only called
   * when it changes.
   */
  reRequestReviewMessages?: {
    reviewId: number;
    reviewerId: number;
    isLinkShown: boolean;
    /** slack did not take the last update: tried again while under a limit */
    failedUpdates?: number;
  }[];
  /**
   * What the slack home offers the author and the assignees: compared after
   * each event, so that their home is only republished when it changes.
   */
  slackHomeOwnerActions?: {
    canMerge: boolean;
    reviewerIdsToAskAgain: number[];
  };
  /**
   * By reviewer id, when they posted why they decline the review asked from
   * them by name. Kept once their request is removed: the bot does not ask
   * them by itself. Ended when a person asks them by name again, or when
   * they submit a review.
   */
  reviewDeclines?: Record<User["_id"], Date>;
  creator?: BasicUser;
  assignees: BasicUser[];
  labels?: LabelEmbed[];
  /**
   * Who added the automerge label, checked the box or enabled auto-merge: the
   * later events retrying the merge are sent by someone else. Absent when no
   * automerge is requested, and on a pull request labeled before this field
   * was written: reviewflow then merges in its own name. Only the id decides,
   * the login is for display. `baseRef` is the base branch it was requested
   * for: reviewflow merges in no other one.
   */
  autoMergeRequestedBy?: {
    id: User["_id"];
    login: User["login"];
    baseRef?: string;
  };
  /**
   * The squash commit message reviewflow expects, for a client enabling
   * auto-merge in the user's name: it cannot compute it without the pull
   * request and reviewflow comment bodies. Absent until the bot updates the
   * pull request.
   */
  autoMergeCommitMessage?: { title: string; body: string };
  /**
   * The head commit the bot checked when it approved on the auto-approve label
   * under the `autoApproveLabel` option: that approval satisfies
   * `restrictAutoMergeTo` for this commit only. Absent while it does not hold.
   */
  autoApprovedHeadSha?: string;
  /** the `autoApproveLabel` option `autoApprovedHeadSha` was checked under, hashed */
  autoApprovedOption?: string;
  /**
   * The last head commit the bot checked on the auto-approve label under the
   * `autoApproveLabel` option, whatever it decided. Absent until it checked
   * one: its decision is pending, so the review requests wait for it.
   */
  autoApproveLabelCheckedHeadSha?: string;
  /**
   * The last push of each account to the head branch, those of reviewflow left
   * out: what `restrictAutoMergeTo` accepted before a push of someone else no
   * longer holds. `userId` is `null` for a push found before its event, or
   * whose event was lost; `previousSha` is the head it replaced.
   */
  lastPushes?: {
    userId: User["_id"] | null;
    at: Date;
    previousSha?: string;
  }[];
  /**
   * Reviewflow merged another branch than the default one in the head branch:
   * its pushes no longer tell that the code was already reviewed.
   */
  hasMergedOtherBase?: boolean;
  /**
   * The authors of the pull request's commits other than its own, credited in
   * the squash commit. Absent until the bot reads the commits.
   */
  commitCoAuthors?: CommitCoAuthor[];
  flowDates?: {
    createdAt: Date;
    openedAt: Date;
    /** last time it left draft, or was reopened */
    readyAt?: Date;
    /** first review request reviewflow saw, not the first review */
    reviewStartedAt?: Date;
    /** submission of the first review by a person other than the author */
    firstReviewedAt?: Date;
    /** since when its reviews approve it; absent while they do not */
    approvedAt?: Date;
    closedAt?: Date;
    /** time reviewflow received the event; absent = unknown */
    lastPushedAt?: Date;
    lastReviewSubmittedAt?: Date;
    /** a conversation comment created, edited or deleted */
    lastCommentActivityAt?: Date;
    /** a review comment created, edited or deleted */
    lastReviewCommentActivityAt?: Date;
    /** the description edited */
    lastBodyEditedAt?: Date;
  };
  /**
   * UTC Monday of `flowDates.createdAt`, and of `flowDates.closedAt` below:
   * what stats group by. Written with these dates only, see
   * `prs/statsWeeks.ts`. Top-level on purpose: mongo only answers a group from
   * an index at full speed when the grouped field is not a dotted path.
   */
  statsOpenedWeek?: Date;
  /** absent while open, never `null` */
  statsEndedWeek?: Date;
  /**
   * How many of its commits someone requested changes on. Two people requesting
   * changes on the same commit send it back once. Absent until its first review.
   */
  sentBackCount?: number;
  // flowHistory: FlowHistory[];
}

export interface PersonalToken extends MongoBaseModel {
  userId: number;
  userLogin: string;
  name: string;
  /** sha-256 hex of the full token, which is never stored */
  hash: string;
  /** start of the token, shown to tell tokens apart */
  prefix: string;
  lastUsedAt?: Date;
  lastUsedIp?: string;
  revokedAt?: Date;
}

/**
 * A signed in browser or editor. Its id is the `jti` of the `auth_gh` jwt (or
 * of the editor token), and a jwt whose session is gone is refused: deleting
 * the session ends every copy of the token, which the signature alone cannot.
 */
export interface AuthSession extends MongoBaseModel {
  userId: number;
  client: "browser" | "editor";
  /** shown to tell the sessions of a user apart; absent for an editor */
  userAgent?: string;
  /** when the jwt expires: the ttl index drops the session then */
  expiresAt: Date;
  /** last time github confirmed the access token in the jwt is still granted */
  githubTokenCheckedAt: Date;
}

export interface AccountOptionsChangedBy {
  id: number;
  login: string;
  at: Date;
  via: "migration" | "repository" | "webapp";
}

/** Written by the bot only: it holds the cache of the options to reload. */
export interface AccountOptionsDocument extends MongoBaseModel<number> {
  /** the account id */
  _id: number;
  accountType: AccountType;
  options: AccountOptions;
  changedBy: AccountOptionsChangedBy;
  /** the options kept in sync with `reviewflow.json` of a private repository of the account */
  repositorySync?: {
    repository: RepositoryRef;
    /** `reviewflow.json` as last written or applied */
    blobSha: string;
    commitSha: string;
    /**
     * the last time the file and the stored options were known equal; absent
     * from a sync not written since this field exists
     */
    syncedAt?: Date;
    /** written before committing, cleared once stored: recovers a crash in between */
    pending?: {
      blobSha: string;
      options: AccountOptions;
      changedBy: AccountOptionsChangedBy;
    };
    divergence?: { reason: string; at: Date; commitSha?: string };
    disabled?: { reason: string; at: Date };
    /** the last commit of `reviewflow.json` GitHub refused, cleared once one is stored */
    writeFailure?: { reason: string; at: Date };
    /** the readme linking the docs, committed when the sync is enabled, could not be */
    readmeFailure?: { reason: string; at: Date };
  };
}

export interface InstallationEvent extends MongoBaseModel {
  installationId: number;
  account: AccountEmbed;
  sender: AccountEmbed;
  action: string;
  data: any;
}

/**
 * A repository an installation has just been given, still to be stored with
 * its open pull requests. The bot imports it a step at a time, paced per
 * installation, and resumes from this document after a restart.
 */
export interface RepositoryImport extends MongoBaseModel<number> {
  installationId: number;
  account: AccountEmbed;
  fullName: string;
  /** who gave the repository, the sender of the events the import replays */
  sender: { id: number; login: string; type: string };
  /** `null` until the repository is stored: then the open pull requests left */
  pendingPrNumbers: number[] | null;
  attempts: number;
  nextAttemptAt: Date;
}

/**
 * A repository whose labels the bot brings in line with the labels of its
 * account, changed since. Run a repository at a time, paced per installation,
 * and resumed from this document after a restart.
 */
export interface LabelsSync extends MongoBaseModel<number> {
  installationId: number;
  account: AccountEmbed;
  attempts: number;
  nextAttemptAt: Date;
}

/**
 * Store the webapp subscribes to: writes going through it notify the liwi
 * resources subscriptions, so a screen updates without a refetch.
 */
type MongoSubscribeStore<Model extends MongoBaseModel<any>> = ReturnType<
  typeof createMongoSubscribeStore<Model>
>;

export interface MongoStores {
  connection: MongoConnection;
  userDmSettings: MongoSubscribeStore<UserDmSettings>;
  users: MongoSubscribeStore<User>;
  orgs: MongoSubscribeStore<Org>;
  orgMembers: MongoSubscribeStore<OrgMember>;
  repositories: MongoSubscribeStore<Repository>;
  labels: MongoStore<Label>;
  orgTeams: MongoStore<OrgTeam>;
  slackTeams: MongoStore<SlackTeam>;
  slackTeamInstallations: MongoStore<SlackTeamInstallation>;
  slackSentMessages: MongoStore<SlackSentMessage>;
  notifications: MongoSubscribeStore<Notification>;
  prs: MongoSubscribeStore<ReviewflowPr>;
  installationsEvents: MongoStore<InstallationEvent>;
  personalTokens: MongoSubscribeStore<PersonalToken>;
  authSessions: MongoSubscribeStore<AuthSession>;
  accountOptions: MongoSubscribeStore<AccountOptionsDocument>;
  repositoryImports: MongoStore<RepositoryImport>;
  labelsSyncs: MongoStore<LabelsSync>;
  // prEvents: MongoStore<PrEventsModel>;
}

export interface InitializedMongoStores extends MongoStores {
  /**
   * Settles once every index is created and every startup cleanup has run;
   * rejects on the first failure. The stores are usable before then.
   */
  ready: Promise<void>;
}

const dayMs = 24 * 60 * 60 * 1000;
/** more than a year, so the 12-month stats are complete to their first week */
const prsRetentionDays = 400;
const doneNotificationsRetentionDays = 30;

const hasCodeName = (error: unknown, codeName: string): boolean =>
  typeof error === "object" &&
  error !== null &&
  "codeName" in error &&
  error.codeName === codeName;

const isNamespaceNotFound = (error: unknown): boolean =>
  hasCodeName(error, "NamespaceNotFound");

const isIndexNotFound = (error: unknown): boolean =>
  hasCodeName(error, "IndexNotFound");

/**
 * The connection alone, from the `MONGO_*` env variables: what a script takes
 * instead of `init()`, which also creates the indexes and runs the retention.
 */
export function createMongoConnection(): MongoConnection {
  if (!process.env.MONGO_DB) {
    throw new Error("MONGO_DB is missing in process.env");
  }

  return new MongoConnection({
    host: process.env.MONGO_HOST || "localhost",
    port: process.env.MONGO_PORT || "27017",
    database: process.env.MONGO_DB,
    user: process.env.MONGO_USER,
    password: process.env.MONGO_USER ? process.env.MONGO_PASSWORD : undefined,
  });
}

/** without its indexes, which `init()` creates: what a script takes */
export const createNotificationsStore = (
  connection: MongoConnection,
): MongoSubscribeStore<Notification> =>
  createMongoSubscribeStore(
    new MongoStore<Notification>(connection, "notifications"),
  );

export default function init(
  connection: MongoConnection = createMongoConnection(),
): InitializedMongoStores {
  // const prEvents = new MongoStore<PrEventsModel>(connection, 'prEvents');
  // prEvents.collection.then((coll) => {
  //   coll.createIndex({ owner: 1, repo: 1, ???: 1 });
  // });

  const userDmSettings = new MongoStore<UserDmSettings>(
    connection,
    "userDmSettings",
  );
  const userDmSettingsReady = userDmSettings.collection.then(async (coll) => {
    await coll.createIndex({ userId: 1, orgId: 1 }, { unique: true });
  });

  const users = new MongoStore<User>(connection, "users");
  const usersReady = users.collection.then(async (coll) => {
    await coll.createIndex({ login: 1 }, { unique: true });
  });

  const orgs = new MongoStore<Org>(connection, "orgs");
  const orgsReady = orgs.collection.then(async (coll) => {
    await coll.createIndex({ login: 1 }, { unique: true });
    await coll.createIndex(
      { installationId: 1 },
      { unique: true, sparse: true },
    );
  });

  const orgMembers = new MongoStore<OrgMember>(connection, "orgMembers");
  const orgMembersReady = orgMembers.collection.then(async (coll) => {
    await coll.createIndex({ "user.id": 1, "org.id": 1 }, { unique: true });
    await coll.createIndex(
      { "org.id": 1, "user.id": 1, "teams.id": 1 },
      { unique: true },
    );
    await coll.createIndex({ "org.id": 1, "teams.id": 1 });
  });

  const orgTeams = new MongoStore<OrgTeam>(connection, "orgTeams");
  const orgTeamsReady = orgTeams.collection.then(async (coll) => {
    await coll.createIndex({ "org.id": 1 });
  });

  const slackSentMessages = new MongoStore<SlackSentMessage>(
    connection,
    "slackSentMessages",
  );
  const slackSentMessagesReady = slackSentMessages.collection.then(
    async (coll) => {
      const legacyIndexName = "account.id_1_account.type_1_type_1_typeId_1";
      // `indexExists` rejects when the collection does not exist yet (fresh
      // database), and there is no legacy index to drop then
      const hasLegacyIndex = await coll
        .indexExists(legacyIndexName)
        .catch((error: unknown) => {
          if (isNamespaceNotFound(error)) return false;
          throw error;
        });
      if (hasLegacyIndex) await coll.dropIndex(legacyIndexName);
      await coll.createIndex({
        "account.id": 1,
        "account.type": 1,
        type: 1,
        typeId: 1,
        messageId: 1,
      });
      // remove older than 14 days
      await coll.deleteMany({
        created: { $lt: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000) },
      });
    },
  );

  const notifications = new MongoStore<Notification>(
    connection,
    "notifications",
  );
  const notificationsReady = notifications.collection.then(async (coll) => {
    await coll.createIndex({ "recipient.id": 1, status: 1, notifiedAt: -1 });
    await coll.createIndex({ "recipient.id": 1, notifiedAt: -1 });
    await coll.createIndex({ "repo.id": 1, "pr.number": 1 });
    await coll.createIndex({ "account.id": 1 });
    await coll.createIndex(
      { doneAt: 1 },
      {
        expireAfterSeconds: (doneNotificationsRetentionDays * dayMs) / 1000,
      },
    );
  });

  const prs = new MongoStore<ReviewflowPr>(connection, "prs");
  const prsReady = prs.collection.then(async (coll) => {
    await coll.createIndex(
      {
        "account.id": 1,
        "repo.id": 1,
        "pr.number": 1,
      },
      { unique: true },
    );
    await coll.createIndex({
      "account.id": 1,
      "repo.id": 1,
      headSha: 1,
    });
    // branch lookup, on ids: `account.login` goes stale on an account rename.
    // `headRepoFullName` is matched in the query, not indexed: few PRs share a
    // head branch name.
    await coll.createIndex({
      "account.id": 1,
      "repo.id": 1,
      headRef: 1,
    });
    await coll.createIndex({
      "account.id": 1,
      "repo.id": 1,
      baseRef: 1,
    });
    // one index per branch of the owned-buckets `$or`, see below
    await coll.createIndex({
      "account.id": 1,
      "assignees.id": 1,
    });
    await coll.createIndex({
      "account.id": 1,
      "creator.id": 1,
    });
    // one index per branch of the review-request `$or`: both paths are arrays,
    // so a compound index over the two would be a parallel-array index, and
    // mongo only unions index scans when every branch has one of its own
    await coll.createIndex({
      "account.id": 1,
      "reviews.reviewRequested.id": 1,
    });
    await coll.createIndex({
      "account.id": 1,
      "reviews.teamReviewRequested.id": 1,
    });
    // the closed list: most recently closed first, within the accounts read
    await coll.createIndex({
      "account.id": 1,
      isClosed: 1,
      "flowDates.closedAt": -1,
    });
    await coll.createIndex(prStatsIndexes.ended);
    await coll.createIndex(prStatsIndexes.opened);
    await coll.createIndex(mergedPrFactsIndex, {
      partialFilterExpression: mergedPrsFilter,
    });
    // the two servers start together: the other one may have dropped it first
    await coll.dropIndex(legacyCycleTimesIndexName).catch((error: unknown) => {
      if (!isIndexNotFound(error)) throw error;
    });
    await coll.createIndex(reviewsByDateIndex);
    // remove with no activity
    await coll.deleteMany({
      updated: { $lt: new Date(Date.now() - prsRetentionDays * dayMs) },
    });
  });

  const slackTeams = new MongoStore<SlackTeam>(connection, "slackTeams");
  const slackTeamInstallations = new MongoStore<SlackTeamInstallation>(
    connection,
    "slackTeamsInstallations",
  );
  const repositories = new MongoStore<Repository>(connection, "repositories");
  const repositoriesReady = repositories.collection.then(async (coll) => {
    await coll.createIndex({
      "account.id": 1,
    });
  });

  const labels = new MongoStore<Label>(connection, "labels");
  const labelsReady = labels.collection.then(async (coll) => {
    await coll.createIndex({ "repo.id": 1 });
    await coll.createIndex({ "account.id": 1 });
  });

  const installationsEvents = new MongoStore<InstallationEvent>(
    connection,
    "installationsEvents",
  );
  const installationsEventsReady = installationsEvents.collection.then(
    async (coll) => {
      await coll.createIndex({ installationId: 1 });
      await coll.createIndex({ "account.login": 1 });
    },
  );

  const repositoryImports = new MongoStore<RepositoryImport>(
    connection,
    "repositoryImports",
  );
  const repositoryImportsReady = repositoryImports.collection.then(
    async (coll) => {
      await coll.createIndex({ nextAttemptAt: 1 });
      await coll.createIndex({ installationId: 1 });
      await coll.createIndex({ "account.id": 1 });
    },
  );

  const labelsSyncs = new MongoStore<LabelsSync>(connection, "labelsSyncs");
  const labelsSyncsReady = labelsSyncs.collection.then(async (coll) => {
    await coll.createIndex({ nextAttemptAt: 1 });
    await coll.createIndex({ installationId: 1 });
    await coll.createIndex({ "account.id": 1 });
  });

  const personalTokens = new MongoStore<PersonalToken>(
    connection,
    "personalTokens",
  );
  const personalTokensReady = personalTokens.collection.then(async (coll) => {
    await coll.createIndex({ hash: 1 }, { unique: true });
    await coll.createIndex({ userId: 1, created: -1 });
  });

  const authSessions = new MongoStore<AuthSession>(connection, "authSessions");
  const authSessionsReady = authSessions.collection.then(async (coll) => {
    await coll.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    await coll.createIndex({ userId: 1 });
  });

  const accountOptions = new MongoStore<AccountOptionsDocument>(
    connection,
    "accountOptions",
  );
  const accountOptionsReady = accountOptions.collection.then(async (coll) => {
    await coll.createIndex({ "repositorySync.repository.id": 1 });
  });

  const ready = Promise.all([
    userDmSettingsReady,
    usersReady,
    orgsReady,
    orgMembersReady,
    orgTeamsReady,
    slackSentMessagesReady,
    notificationsReady,
    prsReady,
    repositoriesReady,
    labelsReady,
    installationsEventsReady,
    repositoryImportsReady,
    labelsSyncsReady,
    personalTokensReady,
    authSessionsReady,
    accountOptionsReady,
  ]).then(() => undefined);

  // return { connection, prEvents };
  return {
    ready,
    connection,
    userDmSettings: createMongoSubscribeStore(userDmSettings),
    users: createMongoSubscribeStore(users),
    orgs: createMongoSubscribeStore(orgs),
    orgMembers: createMongoSubscribeStore(orgMembers),
    orgTeams,
    slackTeams,
    slackTeamInstallations,
    slackSentMessages,
    notifications: createMongoSubscribeStore(notifications),
    repositories: createMongoSubscribeStore(repositories),
    labels,
    prs: createMongoSubscribeStore(prs),
    installationsEvents,
    repositoryImports,
    labelsSyncs,
    personalTokens: createMongoSubscribeStore(personalTokens),
    authSessions: createMongoSubscribeStore(authSessions),
    accountOptions: createMongoSubscribeStore(accountOptions),
  };
}
