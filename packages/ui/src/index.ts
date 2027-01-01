export type {
  PullRequestDataSource,
  PullRequestDiffRange,
  PullRequestDiffRefusal,
  PullRequestDiffState,
  PullRequestDiffsState,
  PullRequestImpactsState,
  PullRequestQuestionsState,
  PullRequestReadingOrderState,
  PullRequestReadState,
  PullRequestShas,
  PullRequestWalkthroughState,
  RepositoryAttachment,
} from "./dataSource.ts";
export {
  PullRequestDataSourceProvider,
  usePullRequestDataSource,
} from "./dataSource.ts";
export type {
  AskAgentProps,
  MarkdownEditorProps,
  PullRequestSlots,
  QuestionWaitingProps,
  RepositoryRefusalReason,
  ReviewAsideProps,
  WalkthroughWritingProps,
} from "./slots.tsx";
export { PullRequestSlotsProvider, usePullRequestSlots } from "./slots.tsx";
export type { PullRequestScreenProps } from "./components/pull-request-screen.tsx";
export { PullRequestScreen } from "./components/pull-request-screen.tsx";
export type { RenderRepoLink } from "./components/pull-request-repo-name.tsx";
export type { PullRequestTab } from "./components/pull-request-panel.tsx";
export {
  PullRequestPanel,
  isPullRequestTab,
} from "./components/pull-request-panel.tsx";
export type { PullRequestSideCardProps } from "./components/pull-request-side-card.tsx";
export { PullRequestSideCard } from "./components/pull-request-side-card.tsx";
export type { MergeStep } from "./components/merge-step.ts";
export { mergeStep } from "./components/merge-step.ts";
export type { RequestReviewStep } from "./components/request-review-step.ts";
export { requestReviewStep } from "./components/request-review-step.ts";
export type {
  MergeActions,
  PullRequestToMerge,
} from "./components/merge-details.tsx";
export { MergeDetails, MergeStepButton } from "./components/merge-details.tsx";
export type {
  PullRequestToRequestReview,
  RequestReviewActions,
} from "./components/request-review-details.tsx";
export {
  RequestReviewDetails,
  RequestReviewStepButton,
} from "./components/request-review-details.tsx";
export type { MergeDialogProps } from "./components/merge-dialog.tsx";
export { MergeDialog } from "./components/merge-dialog.tsx";
export { RequestReviewDialog } from "./components/request-review-dialog.tsx";
export type { PullRequestActionDialogProps } from "./components/pull-request-dialog.tsx";
export { PullRequestDialog } from "./components/pull-request-dialog.tsx";
export type {
  ReviewDeclineAction,
  ReviewRequestAction,
  ReviewRequestActionsProps,
} from "./components/review-request-actions.tsx";
export { ReviewRequestActions } from "./components/review-request-actions.tsx";
export type { PullRequestTarget } from "./components/use-confirm-edit.ts";
export { useConfirmEdit } from "./components/use-confirm-edit.ts";
export type { PullRequestConfirmDataSource } from "./components/use-pull-request-to-confirm.ts";
export { usePullRequestMerge } from "./components/use-pull-request-merge.ts";
export { useReviewRequest } from "./components/use-review-request.ts";
export type { SubjectDialog } from "./components/use-subject-dialog.ts";
export { useSubjectDialog } from "./components/use-subject-dialog.ts";
export { PullRequestTimeline } from "./components/pull-request-timeline.tsx";
export { PullRequestFiles } from "./components/pull-request-files.tsx";
export type { QuestionDraft } from "./components/pull-request-questions.tsx";
export { useQuestionDraft } from "./components/pull-request-questions.tsx";
export { PullRequestReview } from "./components/pull-request-review.tsx";
export { PullRequestCommits } from "./components/pull-request-commits.tsx";
export { DiffRefused } from "./components/pull-request-diff-view.tsx";
export { OmittedFiles } from "./components/omitted-files.tsx";
export type {
  CheckoutHistory,
  CheckoutRead,
  CheckoutTab,
  CheckoutViewProps,
} from "./components/checkout-view.tsx";
export { CheckoutView } from "./components/checkout-view.tsx";
export type {
  CreateWorktreeButtonProps,
  WorktreeCreatedNoticeProps,
} from "./components/create-worktree-button.tsx";
export {
  CreateWorktreeButton,
  WorktreeCreatedNotice,
} from "./components/create-worktree-button.tsx";
export type { CommitFilesPanelProps } from "./components/commit-files-panel.tsx";
export { CommitFilesPanel } from "./components/commit-files-panel.tsx";
export type { ChangedFilesTreeProps } from "./components/changed-files-tree.tsx";
export { ChangedFilesTree } from "./components/changed-files-tree.tsx";
export type { DiffTreeFile as ChangedFile } from "./components/pull-request-diff-tree-files.ts";
export { changedFilesOf } from "./components/pull-request-diff-tree-files.ts";
export type {
  CheckoutFileEditorProps,
  CheckoutFiles,
  CheckoutFileTreeProps,
  CheckoutFileView,
} from "./components/checkout-files.tsx";
export {
  CheckoutFileEditor,
  CheckoutFileTree,
} from "./components/checkout-files.tsx";
export type { BranchPullRequestButtonsProps } from "./components/branch-pull-request-buttons.tsx";
export { BranchPullRequestButtons } from "./components/branch-pull-request-buttons.tsx";
export type {
  RepoSelection,
  RepoSidebarProps,
} from "./components/repo-sidebar.tsx";
export { RepoSidebar } from "./components/repo-sidebar.tsx";
export type {
  BranchCleanupButtonProps,
  BranchCleanupNoticeProps,
} from "./components/branch-cleanup-button.tsx";
export {
  BranchCleanupButton,
  BranchCleanupNotice,
} from "./components/branch-cleanup-button.tsx";
export type { RepoListProps } from "./components/repo-list.tsx";
export { RepoList } from "./components/repo-list.tsx";
export type { RepoListItem } from "./services/repoListSections.ts";
export { matchesRepoSearch } from "./services/repoListSections.ts";
export type {
  CloseProcessesOption,
  DiscardFilesChoiceProps,
  IgnoredFilesProps,
  ProcessesInsideProps,
  RemoveWorktreeButtonProps,
  RemoveWorktreeConfirmation,
  RemoveWorktreeConfirmationProps,
  RemoveWorktreeOptions,
  WorktreeRemovalCheck,
  WorktreeRemovalMessagesProps,
} from "./components/remove-worktree-button.tsx";
export {
  DiscardFilesChoice,
  IgnoredFiles,
  ProcessesInside,
  RemoveWorktreeButton,
  WorktreeRemovalMessages,
  useRemoveWorktreeConfirmation,
} from "./components/remove-worktree-button.tsx";
export {
  branchTrackParts,
  checkoutSummaryParts,
} from "./services/checkoutSummary.ts";
export { formatDataAge } from "./services/formatDataAge.ts";
export type {
  CommitListProps,
  CommitSteps,
} from "./components/commit-list.tsx";
export { CommitHeader, CommitList } from "./components/commit-list.tsx";
export type {
  CheckoutPullButtonProps,
  CheckoutSyncButtonsProps,
} from "./components/checkout-sync-buttons.tsx";
export {
  CheckoutPullButton,
  CheckoutSyncButtons,
} from "./components/checkout-sync-buttons.tsx";
// DiffViewer is the `@reviewflow/ui/diff-viewer` subpath (default export), to be loaded lazily:
// it imports @pierre/diffs. Only its types come from here.
export type {
  DiffStyle,
  DiffViewerProps,
} from "./components/pull-request-diff-viewer.tsx";
export type { PullRequestCollapse } from "./components/pull-request-diff-collapse.ts";
export { usePullRequestCollapse } from "./components/pull-request-diff-collapse.ts";
export { diffFontFamily } from "./components/branch-diff/diff-font.ts";
export { linkInRow } from "./components/link-in-row.ts";
export { revealTopOf, scrollParentOf } from "./components/scroll-parent.ts";
export { MarkdownText } from "./components/markdown-text.tsx";
export type {
  MarkdownElementContext,
  MarkdownElementRenderer,
  MarkdownExtensions,
  MarkdownTextProps,
} from "./components/markdown-text.tsx";
export type {
  GhBlockNode,
  GhElement,
  GhInlineNode,
  GhListItem,
} from "./markdown-github/pair-html.ts";
export { textOf as markdownTextOf } from "./markdown-github/flatten.ts";
export { DiffSettingsProvider } from "./components/branch-diff/use-diff-settings.tsx";
export type { DiffFileOrder } from "@reviewflow/sdk";
export { isDiffFileOrder } from "@reviewflow/sdk";
// From the sdk, not `branch-diff/diff-themes.ts`: that one registers the reviewflow and springbok themes with
// @pierre/diffs, which this index would put in every importer's main bundle.
export type { DiffTheme } from "@reviewflow/sdk";
export { diffThemeNames, diffThemeOptions, diffThemes } from "@reviewflow/sdk";
// DiffWorkerPool is the `@reviewflow/ui/diff-worker-pool` subpath, not exported here: its web
// variant pulls @pierre/diffs and shiki, which this index would put in every importer's main
// bundle. A lazily loaded diff viewer imports the subpath.
export type { CollapsedFiles } from "./components/branch-diff/use-collapsed-files.ts";
export { useCollapsedFiles } from "./components/branch-diff/use-collapsed-files.ts";
export { WhitespaceButton } from "./components/branch-diff/whitespace-button.tsx";
export type { DiffDisplaySettings } from "./components/diff-settings-section.tsx";
export { DiffSettingsSection } from "./components/diff-settings-section.tsx";
export { useUnsavedEdit } from "./services/useUnsavedEdit.ts";
export { CopyableCodeBlock } from "./components/copyable-code-block.tsx";
export { PullRequestReviewDraftProvider } from "./services/PullRequestReviewDraftProvider.tsx";
export type { DraftStore } from "./services/PullRequestDraftsProvider.tsx";
export { PullRequestDraftsProvider } from "./services/PullRequestDraftsProvider.tsx";
export type {
  DraftStorage,
  ExpiringDraftStoreOptions,
} from "./services/expiringDraftStore.ts";
export { createExpiringDraftStore } from "./services/expiringDraftStore.ts";
export { PullRequestSuggestionBatchProvider } from "./services/PullRequestSuggestionBatchProvider.tsx";
export { emojify } from "./services/emojify.ts";
export { errorToMessage } from "./services/errorToMessage.ts";
export { isViewerAuthor } from "./services/isViewerAuthor.ts";
export { prStatusAccents } from "./prStatus.ts";
export * from "./board/index.ts";
export { TextHighlights } from "./components/text-highlights.tsx";
export type {
  InlineAnnotation,
  PlacedHighlight,
  TextHighlightsProps,
} from "./components/text-highlights.tsx";
export { RepositoryAttachmentBanner } from "./components/repository-attachment-banner.tsx";
