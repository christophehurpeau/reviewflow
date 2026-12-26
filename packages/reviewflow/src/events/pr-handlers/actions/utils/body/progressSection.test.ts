import { existsSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StepsState } from "../steps/calcStepsState.ts";
import simpleWithProgressV2 from "./mocks/commentBody-v2-initialAfterEdit-simpleWithProgress.ts";
import {
  createProgressSection,
  progressAnimations,
} from "./progressSection.ts";
import {
  updateCommentBodyInfos,
  updateCommentBodyProgress,
} from "./updateBody.ts";

interface StepsStateChanges {
  write?: Partial<StepsState["write"]>;
  checks?: Partial<StepsState["checks"]>;
  codeReview?: Partial<StepsState["codeReview"]>;
  merge?: Partial<StepsState["merge"]>;
}

const createStepsState = (changes: StepsStateChanges = {}): StepsState => ({
  write: { state: "passed", isDraft: false, isClosed: false, ...changes.write },
  checks: {
    state: "passed",
    isInProgress: false,
    isFailed: false,
    failedNames: [],
    pendingNames: [],
    ...changes.checks,
  },
  codeReview: {
    state: "passed",
    hasRequestedReviewers: false,
    hasRequestedTeams: false,
    hasChangesRequested: false,
    hasApprovals: true,
    isMissingReview: false,
    isMissingApprobation: false,
    isMissingRestrictedApprobation: false,
    isApproved: true,
    changesRequestedByLogins: [],
    requestedReviewerNames: [],
    restrictedApproverNames: [],
    ...changes.codeReview,
  },
  merge: {
    state: "not-started",
    isMerged: false,
    isClosed: false,
    isAutoMergeEnabled: false,
    blockingConversationsCount: 0,
    ...changes.merge,
  },
});

const waitingForChecks = (pendingNames: string[]): StepsState =>
  createStepsState({
    checks: { state: "in-progress", isInProgress: true, pendingNames },
  });

const failedChecks = (failedNames: string[]): StepsState =>
  createStepsState({
    checks: { state: "failed", isFailed: true, failedNames },
  });

const getTitle = (section: string): string | undefined =>
  /^### (.*)$/m.exec(section)?.[1];

describe("createProgressSection", () => {
  beforeEach(() => {
    vi.stubEnv("REVIEWFLOW_NAME", "reviewflow");
    vi.stubEnv("REVIEWFLOW_APP_URL", "https://reviewflow.example");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("shows the animation and the names of the checks while they run", () => {
    expect(createProgressSection(waitingForChecks(["build", "test (24)"])))
      .toBe(`<!-- reviewflow-progress -->
<picture>
<source media="(prefers-color-scheme: dark)" srcset="https://reviewflow.example/pr-comment/checks-running-dark.svg">
<img src="https://reviewflow.example/pr-comment/checks-running-light.svg" width="560" alt="">
</picture>

### Waiting for 2 checks

\`build\` \`test (24)\`

✅ Code · 🟡 Checks · ✅ Review · ⬜ Merge

`);
  });

  it.each<[string, StepsState]>([
    ["1 check failed", failedChecks(["lint"])],
    ["2 checks failed", failedChecks(["lint", "test"])],
    ["Waiting for 1 check", waitingForChecks(["lint"])],
    ["This PR is a draft", createStepsState({ write: { isDraft: true } })],
    [
      "Changes requested by alice",
      createStepsState({
        codeReview: {
          hasChangesRequested: true,
          changesRequestedByLogins: ["reviewflow[bot]", "alice"],
        },
      }),
    ],
    [
      "Waiting for a human review",
      createStepsState({
        codeReview: {
          hasChangesRequested: true,
          changesRequestedByLogins: ["reviewflow[bot]"],
        },
      }),
    ],
    [
      String.raw`Waiting for a review from alice, core\_team`,
      createStepsState({
        codeReview: { requestedReviewerNames: ["alice", "core_team"] },
      }),
    ],
    [
      "Waiting for an approval from bob",
      createStepsState({
        codeReview: {
          isMissingApprobation: true,
          isMissingRestrictedApprobation: true,
          restrictedApproverNames: ["bob"],
        },
      }),
    ],
    [
      "Waiting for a review",
      createStepsState({ codeReview: { isMissingApprobation: true } }),
    ],
    [
      "Waiting for 1 conversation to be resolved",
      createStepsState({ merge: { blockingConversationsCount: 1 } }),
    ],
    ["Ready to merge", createStepsState()],
    ["Merged", createStepsState({ merge: { isMerged: true, isClosed: true } })],
    [
      "Closed without being merged",
      createStepsState({ merge: { isClosed: true } }),
    ],
  ])("is titled %s", (title, stepsState) => {
    expect(getTitle(createProgressSection(stepsState))).toBe(title);
  });

  it("changes the animation with the status", () => {
    expect(createProgressSection(failedChecks(["lint"]))).toContain(
      "/pr-comment/checks-failed-light.svg",
    );
    expect(createProgressSection(createStepsState())).toContain(
      "/pr-comment/ready-light.svg",
    );
  });

  it.each(progressAnimations)("has the images of %s in the webapp", (name) => {
    for (const theme of ["dark", "light"]) {
      const imageUrl = new URL(
        `../../../../../../../webapp/public/pr-comment/${name}-${theme}.svg`,
        import.meta.url,
      );
      expect(existsSync(imageUrl), imageUrl.pathname).toBe(true);
    }
  });

  it("does not list every check of a large matrix", () => {
    const names = Array.from({ length: 12 }, (_, i) => `test-${i}`);
    const section = createProgressSection(waitingForChecks(names));
    expect(section).toContain("`test-9` and 2 more");
    expect(section).not.toContain("test-10");
  });

  it("keeps a check name on one line and in its code span", () => {
    expect(
      createProgressSection(failedChecks(["a`b\n### Options:\n- [x] c"])),
    ).toContain("`a'b ### Options: - [x] c`");
  });

  it("replaces the progress of a comment written before, then itself", () => {
    const readySection = createProgressSection(createStepsState());
    const waiting = updateCommentBodyProgress(
      simpleWithProgressV2,
      waitingForChecks(["build"]),
    );
    expect(waiting).not.toContain("### Progress");

    const ready = updateCommentBodyProgress(waiting, createStepsState());
    expect(ready).toBe(
      readySection +
        simpleWithProgressV2.slice(
          simpleWithProgressV2.indexOf("### Options:"),
        ),
    );
  });

  it("stays before the infos", () => {
    const body = updateCommentBodyInfos(
      updateCommentBodyProgress(simpleWithProgressV2, createStepsState()),
      [{ type: "failure", title: "Invalid title", summary: "" }],
    );
    expect(body.indexOf("### Ready to merge")).toBeLessThan(
      body.indexOf("<!-- reviewflow-infos -->"),
    );
    expect(body.indexOf("<!-- reviewflow-infos -->")).toBeLessThan(
      body.indexOf("### Options:"),
    );
  });
});
