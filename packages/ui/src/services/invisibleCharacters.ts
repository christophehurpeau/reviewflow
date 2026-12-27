/**
 * What reorders or hides text: bidirectional controls, zero-width characters,
 * tags. A joiner after a letter that is not ASCII is left out, being part of an
 * emoji or of the spelling of a word.
 */
const invisible =
  /[\u00AD\u061C\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\u{E0000}-\u{E007F}]|(?<=^|[\0-\u007F])[\u200C\u200D]|(?<!^)\uFEFF/gu;

const nameOf = (character: string): string =>
  `U+${character.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}`;

/** A line with each of them spelled out: `[U+202E]`. */
export const revealInvisible = (line: string): string =>
  line.replaceAll(invisible, (character) => `[${nameOf(character)}]`);

/** The names of the ones the lines hold, each once. */
export const invisibleCharactersOf = (lines: readonly string[]): string[] => [
  ...new Set(
    lines.flatMap((line) => (line.match(invisible) ?? []).map(nameOf)),
  ),
];
