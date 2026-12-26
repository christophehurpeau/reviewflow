import { isThisBotLogin } from "../../../../../utils/github/isBotUser.ts";
import { webappUrl } from "../../../../../webappUrl.ts";
import type { StepState } from "../steps/BaseStepState.ts";
import { steps } from "../steps/calcStepsState.ts";
import type { StepsState } from "../steps/calcStepsState.ts";
import { PROGRESS_MARKER } from "./commentSections.ts";

const MAX_LISTED_CHECKS = 10;

const stepStateEmojis: Record<StepState, string> = {
  "not-started": "⬜",
  "in-progress": "🟡",
  failed: "🔴",
  passed: "✅",
};

/** Drawn by `packages/webapp/build-comment-animations.ts`. */
export const progressAnimations = [
  "draft",
  "checks-running",
  "checks-failed",
  "waiting-review",
  "changes-requested",
  "open-conversations",
  "ready",
  "merged",
  "closed",
] as const;

interface ProgressStatus {
  title: string;
  animation: (typeof progressAnimations)[number];
  detail?: string;
}

const pluralize = (count: number, singular: string, plural: string): string =>
  `${count} ${count === 1 ? singular : plural}`;

const escapeMarkdown = (text: string): string =>
  text.replaceAll(/[!#*<>[\\\]_`|~]/g, String.raw`\$&`);

const toNamesList = (names: string[]): string =>
  names.map(escapeMarkdown).join(", ");

const toInlineCode = (text: string): string =>
  `\`${text.replaceAll("`", "'").replaceAll(/\s+/g, " ").trim()}\``;

const toChecksList = (names: string[]): string => {
  const listedNames = names.slice(0, MAX_LISTED_CHECKS).map(toInlineCode);
  const notListedCount = names.length - listedNames.length;
  return [
    ...listedNames,
    ...(notListedCount > 0 ? [`and ${notListedCount} more`] : []),
  ].join(" ");
};

const calcReviewStatus = (
  codeReview: StepsState["codeReview"],
): ProgressStatus | null => {
  if (codeReview.hasChangesRequested) {
    const reviewerLogins = codeReview.changesRequestedByLogins.filter(
      (login) => !isThisBotLogin(login),
    );
    if (reviewerLogins.length === 0) {
      return {
        title: "Waiting for a human review",
        animation: "waiting-review",
        detail: "The automatic approval no longer holds.",
      };
    }
    return {
      title: `Changes requested by ${toNamesList(reviewerLogins)}`,
      animation: "changes-requested",
    };
  }
  if (codeReview.requestedReviewerNames.length > 0) {
    return {
      title: `Waiting for a review from ${toNamesList(codeReview.requestedReviewerNames)}`,
      animation: "waiting-review",
    };
  }
  if (codeReview.isMissingRestrictedApprobation) {
    return {
      title: `Waiting for an approval from ${toNamesList(codeReview.restrictedApproverNames)}`,
      animation: "waiting-review",
    };
  }
  if (codeReview.isMissingApprobation) {
    return {
      title: "Waiting for a review",
      animation: "waiting-review",
      detail: "Nobody is requested to review this PR yet.",
    };
  }
  return null;
};

const calcProgressStatus = ({
  write,
  checks,
  codeReview,
  merge,
}: StepsState): ProgressStatus => {
  if (merge.isMerged) return { title: "Merged", animation: "merged" };
  if (merge.isClosed) {
    return { title: "Closed without being merged", animation: "closed" };
  }
  if (write.isDraft) return { title: "This PR is a draft", animation: "draft" };

  if (checks.isFailed) {
    const { failedNames } = checks;
    return {
      title: `${pluralize(failedNames.length, "check", "checks")} failed`,
      animation: "checks-failed",
      detail: toChecksList(failedNames),
    };
  }
  if (checks.isInProgress) {
    const { pendingNames } = checks;
    return {
      title: `Waiting for ${pluralize(pendingNames.length, "check", "checks")}`,
      animation: "checks-running",
      detail: toChecksList(pendingNames),
    };
  }

  const reviewStatus = calcReviewStatus(codeReview);
  if (reviewStatus) return reviewStatus;

  if (merge.blockingConversationsCount > 0) {
    return {
      title: `Waiting for ${pluralize(merge.blockingConversationsCount, "conversation", "conversations")} to be resolved`,
      animation: "open-conversations",
    };
  }
  return { title: "Ready to merge", animation: "ready" };
};

/** The title follows the image and says the same: it needs no alt text. */
const createAnimation = (animation: ProgressStatus["animation"]): string => {
  const imageUrl = (theme: "dark" | "light"): string =>
    webappUrl(`/pr-comment/${animation}-${theme}.svg`);
  return [
    "<picture>",
    `<source media="(prefers-color-scheme: dark)" srcset="${imageUrl("dark")}">`,
    `<img src="${imageUrl("light")}" width="560" alt="">`,
    "</picture>",
  ].join("\n");
};

export const createProgressSection = (stepsState: StepsState): string => {
  const { title, animation, detail } = calcProgressStatus(stepsState);

  const paragraphs = [
    createAnimation(animation),
    `### ${title}`,
    ...(detail ? [detail] : []),
    steps
      .map(
        ({ name, key }) => `${stepStateEmojis[stepsState[key].state]} ${name}`,
      )
      .join(" · "),
  ];

  return `${PROGRESS_MARKER}\n${paragraphs.join("\n\n")}\n\n`;
};
