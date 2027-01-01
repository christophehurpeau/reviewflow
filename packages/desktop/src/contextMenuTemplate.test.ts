import { describe, expect, it } from "vitest";
import type { ContextMenuParams } from "electron";
import type { ContextMenuActions } from "./contextMenuTemplate.ts";
import { contextMenuTemplate } from "./contextMenuTemplate.ts";

const actions: ContextMenuActions = {
  replaceMisspelling: () => {},
  learnSpelling: () => {},
  openLink: () => {},
  copyText: () => {},
  copyImage: () => {},
  inspect: null,
};

const labels = (
  params: Partial<ContextMenuParams>,
  given: ContextMenuActions = actions,
): unknown[] =>
  contextMenuTemplate(
    {
      misspelledWord: "",
      dictionarySuggestions: [],
      linkURL: "",
      mediaType: "none",
      isEditable: false,
      selectionText: "",
      editFlags: {
        canCut: true,
        canCopy: true,
        canPaste: true,
        canSelectAll: true,
      },
      ...params,
    } as ContextMenuParams,
    given,
  ).map(({ label, role, type }) => label ?? role ?? type);

describe("contextMenuTemplate", () => {
  it("offers nothing where there is nothing to do", () => {
    expect(labels({})).toEqual([]);
  });

  it("copies a selection", () => {
    expect(labels({ selectionText: "some text" })).toEqual(["copy"]);
  });

  it("corrects and edits in a field", () => {
    expect(
      labels({
        isEditable: true,
        misspelledWord: "teh",
        dictionarySuggestions: ["the", "ten"],
      }),
    ).toEqual([
      "the",
      "ten",
      "Learn Spelling",
      "separator",
      "cut",
      "copy",
      "paste",
      "selectAll",
    ]);
  });

  it("opens and copies a link, and inspects in development", () => {
    expect(
      labels(
        { linkURL: "https://example.com/" },
        { ...actions, inspect: () => {} },
      ),
    ).toEqual(["Open Link", "Copy Link", "separator", "Inspect Element"]);
  });
});
