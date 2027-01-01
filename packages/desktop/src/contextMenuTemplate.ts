import type { ContextMenuParams, MenuItemConstructorOptions } from "electron";

const maxSuggestions = 5;

export interface ContextMenuActions {
  replaceMisspelling: (word: string) => void;
  learnSpelling: (word: string) => void;
  openLink: (url: string) => void;
  copyText: (text: string) => void;
  copyImage: () => void;
  inspect: (() => void) | null;
}

type Group = MenuItemConstructorOptions[];

const spellingGroup = (
  { misspelledWord, dictionarySuggestions }: ContextMenuParams,
  actions: ContextMenuActions,
): Group =>
  misspelledWord === ""
    ? []
    : [
        ...dictionarySuggestions
          .slice(0, maxSuggestions)
          .map((word): MenuItemConstructorOptions => ({
            label: word,
            click: () => {
              actions.replaceMisspelling(word);
            },
          })),
        {
          label: "Learn Spelling",
          click: () => {
            actions.learnSpelling(misspelledWord);
          },
        },
      ];

const linkGroup = (
  { linkURL }: ContextMenuParams,
  actions: ContextMenuActions,
): Group =>
  linkURL === ""
    ? []
    : [
        {
          label: "Open Link",
          click: () => {
            actions.openLink(linkURL);
          },
        },
        {
          label: "Copy Link",
          click: () => {
            actions.copyText(linkURL);
          },
        },
      ];

const editGroup = ({
  isEditable,
  selectionText,
  editFlags,
}: ContextMenuParams): Group => {
  if (isEditable) {
    return [
      { role: "cut", enabled: editFlags.canCut },
      { role: "copy", enabled: editFlags.canCopy },
      { role: "paste", enabled: editFlags.canPaste },
      { role: "selectAll", enabled: editFlags.canSelectAll },
    ];
  }
  return selectionText.trim() === "" ? [] : [{ role: "copy" }];
};

/** Empty when there is nothing to offer: no menu is shown then. */
export const contextMenuTemplate = (
  params: ContextMenuParams,
  actions: ContextMenuActions,
): MenuItemConstructorOptions[] => {
  const { inspect } = actions;
  const groups: Group[] = [
    spellingGroup(params, actions),
    linkGroup(params, actions),
    params.mediaType === "image"
      ? [{ label: "Copy Image", click: actions.copyImage }]
      : [],
    editGroup(params),
    inspect ? [{ label: "Inspect Element", click: inspect }] : [],
  ];
  return groups
    .filter((group) => group.length > 0)
    .flatMap((group, index) =>
      index === 0 ? group : [{ type: "separator" as const }, ...group],
    );
};
