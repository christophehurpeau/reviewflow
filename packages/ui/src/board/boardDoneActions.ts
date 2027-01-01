import type { PullRequestDoneAction, ReviewflowBoardPr } from "@reviewflow/sdk";

/** `apply` of the board's buckets, see `DoneActionsList`. */
export const applyBoardDoneAction = (
  pr: ReviewflowBoardPr,
  bucketKey: string,
  action: PullRequestDoneAction,
): ReviewflowBoardPr | null => {
  switch (action.kind) {
    case "merge": {
      return null;
    }
    case "enableAutoMerge": {
      return pr.viewerState?.canMerge
        ? { ...pr, viewerState: { ...pr.viewerState, canMerge: false } }
        : pr;
    }
    // made in the webapp, whose page the row opens
    case "decline": {
      return pr;
    }
    case "requestReview": {
      const asked = new Set(action.logins.map((login) => login.toLowerCase()));
      const remaining = pr.changesRequestedBy.filter(
        (login) => !asked.has(login.toLowerCase()),
      );
      // a live event changes the row before the board moves it
      if (bucketKey === "changes-requested" && remaining.length === 0) {
        return null;
      }
      if (
        remaining.length === pr.changesRequestedBy.length ||
        !pr.viewerState
      ) {
        return pr;
      }
      // whoever remains could not be asked: nothing is left to offer
      return {
        ...pr,
        viewerState: { ...pr.viewerState, canRequestReviewAgain: false },
      };
    }
    default: {
      return action satisfies never;
    }
  }
};
