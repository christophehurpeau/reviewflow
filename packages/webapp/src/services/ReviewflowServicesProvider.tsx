import type {
  AccountOptionsService,
  AdminService,
  AuthSessionsService,
  NotificationsService,
  OrgsService,
  PersonalTokensService,
  PrsService,
  PullRequestsService,
  RepositoriesService,
  StatsService,
  UsersService,
} from "@reviewflow/modules";
import { createResourceClientService } from "liwi-resources-client";
import type { ReactNode } from "react";
import { createContext, use, useState } from "react";
import { TransportClientContext } from "react-liwi";

const createUsersServiceClient = createResourceClientService<UsersService>(
  "users",
  {
    queries: { queryMe: null },
    operations: {
      getAuthenticatedUser: null,
      forceSync: null,
      setMergeBy: null,
      setOpenPullRequestsIn: null,
    },
  },
);

const createOrgsServiceClient = createResourceClientService<OrgsService>(
  "orgs",
  {
    queries: {
      queryMyOrgs: null,
      queryOrgSettings: null,
      queryMyDmSettings: null,
      queryOrgPersonalTokensPolicy: null,
      queryOrgMergeByPolicy: null,
      queryOrgTeams: null,
    },
    operations: {
      setDmSetting: null,
      setTeamSilenced: null,
      forceSync: null,
      setAllowPersonalTokens: null,
      setMyOrgMergeBy: null,
      setOrgMergeBy: null,
    },
  },
);

const createAccountOptionsServiceClient =
  createResourceClientService<AccountOptionsService>("accountOptions", {
    queries: { queryAccountOptions: null, queryPublicHolidaysCountries: null },
    operations: {
      setAccountOptions: null,
      setAccountOptionsRepositorySync: null,
      overwriteAccountOptionsRepository: null,
    },
  });

const createRepositoriesServiceClient =
  createResourceClientService<RepositoriesService>("repositories", {
    queries: { queryAccountRepositories: null, queryRepository: null },
    operations: { syncRepository: null, getRepositoryLabels: null },
  });

const createPrsServiceClient = createResourceClientService<PrsService>("prs", {
  queries: { queryMyPrs: null },
  operations: {
    getPrHeading: null,
    startReview: null,
    getReviewDecline: null,
    declineReview: null,
    enableAutoMerge: null,
  },
});

const createPullRequestsServiceClient =
  createResourceClientService<PullRequestsService>("pullRequests", {
    queries: {},
    operations: {
      getReviewflowPr: null,
      getPart: null,
      getCandidates: null,
      getRevisions: null,
      getDiff: null,
      edit: null,
    },
  });

const createNotificationsServiceClient =
  createResourceClientService<NotificationsService>("notifications", {
    queries: { queryMyNotifications: null },
    operations: {},
  });

const createStatsServiceClient = createResourceClientService<StatsService>(
  "stats",
  {
    queries: {
      queryPrStats: null,
      queryPrCycleTimes: null,
      queryPrReviewResults: null,
      queryReviewLoad: null,
      queryWaitingPrs: null,
      queryStatsCalendars: null,
    },
    operations: {},
  },
);

const createPersonalTokensServiceClient =
  createResourceClientService<PersonalTokensService>("personalTokens", {
    queries: { queryMyPersonalTokens: null },
    operations: {
      createPersonalToken: null,
      regeneratePersonalToken: null,
      revokePersonalToken: null,
    },
  });

const createAuthSessionsServiceClient =
  createResourceClientService<AuthSessionsService>("authSessions", {
    queries: { queryMyAuthSessions: null },
    operations: { revokeAuthSession: null, revokeOtherAuthSessions: null },
  });

const createAdminServiceClient = createResourceClientService<AdminService>(
  "admin",
  {
    queries: { queryAdminOrgs: null, queryAdminUsers: null },
    operations: { setAccountPaidEnabled: null },
  },
);

interface ReviewflowServices {
  adminService: AdminService;
  usersService: UsersService;
  orgsService: OrgsService;
  accountOptionsService: AccountOptionsService;
  repositoriesService: RepositoriesService;
  prsService: PrsService;
  pullRequestsService: PullRequestsService;
  notificationsService: NotificationsService;
  statsService: StatsService;
  personalTokensService: PersonalTokensService;
  authSessionsService: AuthSessionsService;
}

const ReviewflowServicesContext = createContext<ReviewflowServices | undefined>(
  undefined,
);

export const useReviewflowServices = (): ReviewflowServices => {
  const services = use(ReviewflowServicesContext);
  if (!services) {
    throw new Error("Missing ReviewflowServicesProvider");
  }
  return services;
};

interface ReviewflowServicesProviderProps {
  children: ReactNode;
}

export function ReviewflowServicesProvider({
  children,
}: ReviewflowServicesProviderProps): ReactNode {
  const transportClient = use(TransportClientContext);
  // oxlint-disable-next-line react/hook-use-state -- created once, never replaced
  const [services] = useState<ReviewflowServices>(() => ({
    adminService: createAdminServiceClient(transportClient),
    usersService: createUsersServiceClient(transportClient),
    orgsService: createOrgsServiceClient(transportClient),
    accountOptionsService: createAccountOptionsServiceClient(transportClient),
    repositoriesService: createRepositoriesServiceClient(transportClient),
    prsService: createPrsServiceClient(transportClient),
    pullRequestsService: createPullRequestsServiceClient(transportClient),
    notificationsService: createNotificationsServiceClient(transportClient),
    statsService: createStatsServiceClient(transportClient),
    personalTokensService: createPersonalTokensServiceClient(transportClient),
    authSessionsService: createAuthSessionsServiceClient(transportClient),
  }));

  return (
    <ReviewflowServicesContext value={services}>
      {children}
    </ReviewflowServicesContext>
  );
}
