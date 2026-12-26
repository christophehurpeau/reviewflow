import type { PullRequestsService } from "@reviewflow/modules";
import type {
  PullRequestDiffResponse,
  PullRequestFilesResponse,
  PullRequestPart,
  PullRequestPartResponse,
  PullRequestRef,
  PullRequestSummary,
} from "@reviewflow/sdk";
import {
  isPullRequestPart,
  provisionalDetailOf,
  reviewflowChecksOfHead,
  withFileViewed,
} from "@reviewflow/sdk";
import type {
  PullRequestDataSource,
  PullRequestDiffRange,
  PullRequestReadState,
} from "@reviewflow/ui";
import {
  keepPreviousData,
  queryOptions,
  useQuery,
} from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { ResourcesServerError } from "liwi-resources-client";
import { errorToMessage } from "#/errorToMessage.ts";

type Operations = PullRequestsService["operations"];

/** a part shown again within this delay is not read again: each read spends the user's GitHub quota */
const staleTime = 60_000;

const pullRequestKey = ({ ownerRepo, number }: PullRequestRef) =>
  ["pullRequest", ownerRepo.toLowerCase(), number] as const;

const partsKey = (ref: PullRequestRef) =>
  [...pullRequestKey(ref), "part"] as const;

const reviewflowPrKey = (ref: PullRequestRef) =>
  [...pullRequestKey(ref), "reviewflow"] as const;

/** the parts reviewflow's copy stands in for */
const reviewflowCopyParts: readonly PullRequestPart[] = ["detail", "checks"];

const refOf = ({ ownerRepo, number }: PullRequestRef): PullRequestRef => ({
  ownerRepo,
  number,
});

const stateOf = <T>(query: {
  data: T | undefined;
  isFetching: boolean;
  error: unknown;
}): PullRequestReadState<T> => ({
  value: query.data ?? null,
  // the server has no cache: a value is always an answer from GitHub
  cached: false,
  reading: query.isFetching,
  error: query.error === null ? null : errorToMessage(query.error),
});

/**
 * An edit whose answer never came: the websocket rejects what it was waiting
 * for when it closes, while the server goes on. Told as a failure, it would
 * have the user post their comment twice.
 */
const isAnswerLost = (error: unknown): boolean =>
  !(error instanceof ResourcesServerError) &&
  error instanceof Error &&
  error.message.startsWith("Failed to get ack");

export interface PullRequestDataSourceParams {
  client: QueryClient;
  operations: Operations;
  /** names the viewer of reviewflow's copy */
  userLogin: string;
  /** a hook: false while the websocket is not connected, when nothing can be asked */
  useIsReady: () => boolean;
}

/**
 * The pull request screen over the webapp server, which reads GitHub as the
 * user. A part is read when a component shows it, on the refresh button and
 * after an edit, never on a timer.
 */
export const createPullRequestDataSource = ({
  client,
  operations,
  userLogin,
  useIsReady,
}: PullRequestDataSourceParams): PullRequestDataSource => {
  const reviewflowPrQuery = (ref: PullRequestRef) =>
    queryOptions({
      queryKey: reviewflowPrKey(ref),
      queryFn: () => operations.getReviewflowPr(refOf(ref)),
      staleTime,
    });

  const partQuery = <Part extends PullRequestPart>(
    ref: PullRequestRef,
    part: Part,
  ) =>
    queryOptions({
      queryKey: [...partsKey(ref), part],
      queryFn: () =>
        operations.getPart({ ...refOf(ref), part }) as Promise<
          PullRequestPartResponse<Part>
        >,
      staleTime,
    });

  // the two shas name the range for good: read once, never stale
  const diffQuery = (
    ref: PullRequestRef,
    range: Pick<PullRequestDiffRange, "base" | "head"> | null,
  ) =>
    queryOptions({
      queryKey: [...pullRequestKey(ref), "diff", range?.head, range?.base],
      queryFn: () =>
        operations.getDiff({
          ...refOf(ref),
          head: range!.head,
          base: range!.base,
        }),
      staleTime: Infinity,
    });

  /**
   * reviewflow's copy stands in for two parts: the checks, which it holds for
   * the head GitHub reports, so GitHub is not asked for them; and the detail,
   * shown as a cached read until GitHub answers.
   */
  const usePart = <Part extends PullRequestPart>(
    ref: PullRequestRef,
    part: Part,
  ): PullRequestReadState<PullRequestPartResponse<Part>> => {
    const isReady = useIsReady();
    const isChecks = part === "checks";
    const isDetail = part === "detail";
    const reviewflowRead = useQuery({
      ...reviewflowPrQuery(ref),
      enabled: isReady && (isChecks || isDetail),
    });
    const reviewflowPr = reviewflowRead.data?.pr ?? null;
    // follows the detail read by the screen, without asking for it
    const detail = useQuery({ ...partQuery(ref, "detail"), enabled: false });
    const headSha = detail.data?.pullRequest.headSha ?? null;
    const reviewflowChecks = isChecks
      ? reviewflowChecksOfHead(
          reviewflowPr,
          headSha,
          new Date(reviewflowRead.dataUpdatedAt).toISOString(),
        )
      : null;
    const query = useQuery({
      ...partQuery(ref, part),
      enabled:
        isReady &&
        (!isChecks ||
          (reviewflowRead.status !== "pending" && reviewflowChecks === null)),
    });

    if (reviewflowChecks !== null) {
      const state: PullRequestReadState<PullRequestPartResponse<"checks">> = {
        value: reviewflowChecks,
        cached: false,
        reading: reviewflowRead.isFetching,
        error: null,
      };
      return state as PullRequestReadState<PullRequestPartResponse<Part>>;
    }
    const state = stateOf(query);
    if (isDetail && query.data === undefined && reviewflowPr !== null) {
      const provisional = provisionalDetailOf(reviewflowPr, userLogin);
      if (provisional !== null) {
        const provisionalState: PullRequestReadState<
          PullRequestPartResponse<"detail">
        > = { ...state, value: provisional, cached: true };
        return provisionalState as PullRequestReadState<
          PullRequestPartResponse<Part>
        >;
      }
    }
    if (isChecks && reviewflowRead.isFetching) {
      return { ...state, reading: true };
    }
    return state;
  };

  const readDiffs = async (
    ref: PullRequestRef,
    ranges: readonly PullRequestDiffRange[],
  ): Promise<PullRequestDiffResponse[]> => {
    const diffs: PullRequestDiffResponse[] = [];
    // one at a time: GitHub limits the requests a user sends at once
    for (const range of ranges) {
      diffs.push(await client.query(diffQuery(ref, range)));
    }
    return diffs;
  };

  const reload: PullRequestDataSource["reload"] = async (ref, parts) => {
    const key = partsKey(ref);
    const wanted = (part: unknown): part is PullRequestPart =>
      isPullRequestPart(part) && (parts === undefined || parts.includes(part));
    try {
      await Promise.all([
        client.invalidateQueries({
          predicate: ({ queryKey }) =>
            queryKey.length === key.length + 1 &&
            key.every((segment, index) => queryKey[index] === segment) &&
            wanted(queryKey[key.length]),
          refetchType: "active",
        }),
        reviewflowCopyParts.some(wanted)
          ? client.invalidateQueries({
              queryKey: reviewflowPrKey(ref),
              refetchType: "active",
            })
          : undefined,
      ]);
    } catch {
      // the queries hold their failure, which the screen shows
    }
  };

  return {
    readsFromGitHubOnly: true,

    useSummary: (ref): PullRequestSummary | null => {
      const isReady = useIsReady();
      const pr = useQuery({ ...reviewflowPrQuery(ref), enabled: isReady }).data
        ?.pr;
      return pr ? { ...pr, checksConclusion: pr.checks.conclusion } : null;
    },

    usePart,

    useReviewflowPr: (ref) => {
      const isReady = useIsReady();
      return stateOf(useQuery({ ...reviewflowPrQuery(ref), enabled: isReady }));
    },

    useCandidates: (ref) => {
      const isReady = useIsReady();
      return stateOf(
        useQuery({
          queryKey: [...pullRequestKey(ref), "candidates"],
          queryFn: () => operations.getCandidates(refOf(ref)),
          staleTime: Infinity,
          enabled: isReady,
        }),
      );
    },

    useRevisions: (ref, subjectId) => {
      const isReady = useIsReady();
      return stateOf(
        useQuery({
          queryKey: [...pullRequestKey(ref), "revisions", subjectId],
          queryFn: () => operations.getRevisions({ ...refOf(ref), subjectId }),
          staleTime,
          enabled: isReady,
        }),
      );
    },

    useDiff: (ref, range) => {
      const isReady = useIsReady();
      const query = useQuery({
        ...diffQuery(ref, range),
        enabled: isReady && range !== null,
        placeholderData: keepPreviousData,
      });
      return {
        ...stateOf(query),
        cached: query.isPlaceholderData,
        step: null,
        refused: null,
      };
    },

    useDiffs: (ref, ranges) => {
      const isReady = useIsReady();
      const query = useQuery({
        queryKey: [
          ...pullRequestKey(ref),
          "diffs",
          ...(ranges ?? []).flatMap(({ head, base }) => [head, base]),
        ],
        queryFn: () => readDiffs(ref, ranges!),
        staleTime: Infinity,
        enabled: isReady && ranges !== null,
      });
      return { ...stateOf(query), refused: null };
    },

    // unfolding needs both sides of the diff, which GitHub's patch does not name
    readFileAtSha: () =>
      Promise.reject(new Error("The rest of the file is not available here")),

    edit: async (ref, edit) => {
      try {
        const answer = await operations.edit({ ...refOf(ref), edit });
        if (edit.kind === "viewed") {
          // a viewed mark stales no part, so the files held take it in place
          client.setQueryData<PullRequestFilesResponse>(
            [...partsKey(ref), "files"],
            (files) =>
              files === undefined
                ? undefined
                : withFileViewed(files, edit.path, edit.viewed),
          );
        }
        return answer;
      } catch (error) {
        if (!isAnswerLost(error)) throw error;
        // read again once connected: what is shown then says whether it landed
        await reload(ref);
        throw new Error(
          "The connection was lost before GitHub's answer, so this may have been done. Check the pull request before trying again",
          { cause: error },
        );
      }
    },

    reload,
  };
};
