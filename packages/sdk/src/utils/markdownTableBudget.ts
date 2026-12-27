/**
 * The parser makes a cell per column of the header on every line of a table,
 * however short: a comment of an ordinary size can ask for a hundred million.
 */
const maxTableCells = 20_000;

const blankLine = /^[\s>]*$/;
const delimiterLine = /^[\s>|:-]+$/;

/**
 * Whether the tables of a markdown text may hold too many cells to be parsed.
 * Never less than what the parser would make: a table ends at a blank line at
 * the latest, and has as many columns as its header has pipes, plus one.
 */
export const exceedsTableBudget = (markdown: string): boolean => {
  const lines = markdown.split(/\r\n?|\n/);
  let cells = 0;
  let rows = 0;
  let columns = 0;
  for (const [index, line] of lines.entries()) {
    if (blankLine.test(line)) {
      cells += rows * columns;
      rows = 0;
      columns = 0;
      continue;
    }
    rows += 1;
    if (line.includes("|") && delimiterLine.test(lines[index + 1] ?? "")) {
      columns = Math.max(columns, line.split("|").length);
    }
  }
  return cells + rows * columns > maxTableCells;
};
