export const PROGRESS_MARKER = "<!-- reviewflow-progress -->";
export const INFOS_MARKER = "<!-- reviewflow-infos -->";
export const OPTIONS_MARKER = "<!-- reviewflow-options -->";

/** Each section holds its heading and the blank lines that end it. */
export interface CommentSections {
  progress: string;
  infos: string;
  commitNotes: string;
  options: string;
}

type SectionName = keyof CommentSections;

/** The headings are the ones of the comments written before the markers. */
const sectionStarts: { name: SectionName; regexp: RegExp }[] = [
  {
    name: "progress",
    regexp: /^(?:<!-- reviewflow-progress -->|####? Progress\b)/m,
  },
  { name: "infos", regexp: /^(?:<!-- reviewflow-infos -->|####? Infos\b)/m },
];
const commitNotesStart = /^####? Commits Notes\b/m;
const optionsStart = /^(?:<!-- reviewflow-options -->|####? Options:)/gm;

const emptySections: CommentSections = {
  progress: "",
  infos: "",
  commitNotes: "",
  options: "",
};

const splitAt = (text: string, index: number): [string, string] =>
  index === -1 ? [text, ""] : [text.slice(0, index), text.slice(index)];

/**
 * The options are written last, after the commit notes copied from the pull
 * request's commits: only the last start counts, so that a note cannot pass
 * for an option.
 */
const findOptionsIndex = (commentBody: string): number =>
  [...commentBody.matchAll(optionsStart)].at(-1)?.index ?? -1;

export const splitCommentSections = (commentBody: string): CommentSections => {
  const [beforeOptions, options] = splitAt(
    commentBody,
    findOptionsIndex(commentBody),
  );
  const [beforeNotes, commitNotes] = splitAt(
    beforeOptions,
    beforeOptions.search(commitNotesStart),
  );
  const starts = sectionStarts
    .map(({ name, regexp }) => ({ name, index: beforeNotes.search(regexp) }))
    .filter(({ index }) => index !== -1)
    .toSorted((a, b) => a.index - b.index);

  return {
    ...emptySections,
    ...Object.fromEntries(
      starts.map(({ name, index }, i) => [
        name,
        beforeNotes.slice(index, starts[i + 1]?.index),
      ]),
    ),
    commitNotes,
    options,
  };
};

const joinCommentSections = ({
  progress,
  infos,
  commitNotes,
  options,
}: CommentSections): string => [progress, infos, commitNotes, options].join("");

/** A body the bot did not write has no section: it is left as it is. */
export const replaceCommentSections = (
  commentBody: string,
  replacements: Partial<CommentSections>,
): string => {
  const sections = splitCommentSections(commentBody);
  if (Object.values(sections).every((section) => section === "")) {
    return commentBody;
  }
  return joinCommentSections({ ...sections, ...replacements });
};

export const createCommentFromSections = (
  sections: Partial<CommentSections>,
): string => joinCommentSections({ ...emptySections, ...sections });
