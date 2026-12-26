/**
 * Regenerate the animations heading the bot's pull request comment, one per
 * status of the pull request, in packages/webapp/public/pr-comment.
 *
 * Usage: pnpm --filter @reviewflow/webapp run build:comment-animations
 *
 * Characters of a diff flow through a phosphor glyph drawn in ascii. What
 * waits for something loops; what is settled plays once, then stays still. The
 * bot names the scenes in `progressSection.ts`.
 *
 * The files live here because the webapp is what serves public files, and
 * github loads the images of a comment by url. An svg loaded as an image runs
 * no script, so it is animated in css only, and one file is written per theme:
 * github picks it with a `<picture>`, following the theme set on github, which
 * a media query inside the svg would not.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import type { Page } from "playwright";
import { chromium } from "playwright";
import {
  brandGlyphName,
  readIconSource,
  readPaletteColor,
} from "./brand-mark.ts";

const outputDir = new URL("./public/pr-comment/", import.meta.url);

const cellWidth = 7;
const cellHeight = 9;
const columnsCount = 102;
const rowsCount = 11;
const width = columnsCount * cellWidth;
const height = rowsCount * cellHeight;

type Tone = "danger" | "info" | "muted" | "success" | "warning";
type Theme = "dark" | "light";

type StreamMotion = "backward" | "forward" | "still" | "stopping" | "typing";
type GlyphMotion = "appear" | "blink" | "pulse" | "shake" | "wave" | "write";

interface Stream {
  characters: string;
  tone: Tone;
  motion: StreamMotion;
}

interface Scene {
  glyphName: string;
  /** Drawn in place of the glyph while it blinks. */
  blinkGlyphName?: string;
  glyphTone: Tone;
  glyphMotion: GlyphMotion;
  incoming?: Stream;
  outgoing?: Stream;
}

/**
 * A branch joining the main line, drawn here for this grid:
 * phosphor's `GitMerge` is too detailed for a square of so few characters.
 */
const mergedGlyphName = "MergedBranch";
const mergedGlyphMarkup = [
  '<g fill="none" stroke="#000" stroke-width="11">',
  '<path d="M0 22.5H168"/>',
  '<path d="M0 76.5H52C104 76.5 82 22.5 136 22.5"/>',
  "</g>",
  '<circle cx="24.5" cy="22.5" r="15"/>',
  '<circle cx="24.5" cy="76.5" r="15"/>',
  '<circle cx="136.5" cy="22.5" r="17"/>',
].join("");

const diffCharacters = "+-+-{}/<>=;";
const passedCharacters = "+·+·:";

const scenes: Record<string, Scene> = {
  draft: {
    glyphName: "PencilSimple",
    glyphTone: "muted",
    glyphMotion: "write",
    incoming: { characters: diffCharacters, tone: "muted", motion: "typing" },
  },
  "checks-running": {
    glyphName: brandGlyphName,
    glyphTone: "success",
    glyphMotion: "wave",
    incoming: { characters: diffCharacters, tone: "muted", motion: "forward" },
    outgoing: {
      characters: passedCharacters,
      tone: "success",
      motion: "forward",
    },
  },
  "checks-failed": {
    glyphName: "X",
    glyphTone: "danger",
    glyphMotion: "shake",
    incoming: { characters: diffCharacters, tone: "muted", motion: "stopping" },
  },
  "waiting-review": {
    glyphName: "Eye",
    blinkGlyphName: "EyeClosed",
    glyphTone: "warning",
    glyphMotion: "blink",
    incoming: {
      characters: passedCharacters,
      tone: "success",
      motion: "forward",
    },
  },
  "changes-requested": {
    glyphName: "ArrowUUpLeft",
    glyphTone: "danger",
    glyphMotion: "pulse",
    incoming: {
      characters: diffCharacters,
      tone: "danger",
      motion: "backward",
    },
  },
  "open-conversations": {
    glyphName: "ChatCircleDots",
    glyphTone: "info",
    glyphMotion: "pulse",
    incoming: {
      characters: passedCharacters,
      tone: "success",
      motion: "forward",
    },
  },
  ready: {
    glyphName: brandGlyphName,
    glyphTone: "success",
    glyphMotion: "appear",
    incoming: {
      characters: passedCharacters,
      tone: "success",
      motion: "stopping",
    },
    outgoing: {
      characters: passedCharacters,
      tone: "success",
      motion: "stopping",
    },
  },
  merged: {
    glyphName: mergedGlyphName,
    glyphTone: "success",
    glyphMotion: "appear",
    incoming: {
      characters: diffCharacters,
      tone: "success",
      motion: "stopping",
    },
    outgoing: {
      characters: diffCharacters,
      tone: "success",
      motion: "stopping",
    },
  },
  closed: {
    glyphName: "Prohibit",
    glyphTone: "muted",
    glyphMotion: "appear",
    incoming: { characters: diffCharacters, tone: "muted", motion: "still" },
  },
};

const mutedColor = readPaletteColor("light", "disabled-muted");

const toneColors: Record<Theme, Record<Tone, string>> = {
  light: {
    muted: mutedColor,
    success: readPaletteColor("light_brand", "enabled"),
    danger: readPaletteColor("light_danger", "enabled"),
    warning: readPaletteColor("light_warning", "enabled"),
    info: readPaletteColor("light_info", "enabled"),
  },
  dark: {
    muted: mutedColor,
    success: readPaletteColor("dark_brand", "border-sharp"),
    danger: readPaletteColor("dark_danger", "border-sharp"),
    warning: readPaletteColor("dark_warning", "border-sharp"),
    info: readPaletteColor("dark_info", "border-sharp"),
  },
};

type Random = () => number;

/** Seeded, so that a run without any change writes the same files. */
const createRandom = (seed: number): Random => {
  let state = seed;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return state / 2_147_483_647;
  };
};

const pickCharacter = (characters: string, random: Random): string =>
  characters[Math.floor(random() * characters.length)]!;

interface Cell {
  column: number;
  character: string;
}

const escapeXml = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const renderRow = (cells: Cell[], row: number): string => {
  if (cells.length === 0) return "";
  const x = cells.map(({ column }) => column * cellWidth).join(" ");
  const characters = cells.map(({ character }) => character).join("");
  return `<text x="${x}" y="${(row + 1) * cellHeight - 1}">${escapeXml(characters)}</text>`;
};

interface RenderStreamParams {
  characters: string;
  columns: number;
  random: Random;
}

/** Written twice side by side: moving it by its own width loops seamlessly. */
const renderStream = ({
  characters,
  columns,
  random,
}: RenderStreamParams): string => {
  const middleRow = (rowsCount - 1) / 2;
  return Array.from({ length: rowsCount }, (_, row) => {
    const density = 0.42 - Math.abs(row - middleRow) * 0.07;
    const cells = Array.from({ length: columns }, (__, column) => column)
      .filter(() => random() < density)
      .map((column) => ({
        column,
        character: pickCharacter(characters, random),
      }));
    const nextCells = cells.map(({ column, character }) => ({
      column: column + columns,
      character,
    }));
    return renderRow([...cells, ...nextCells], row);
  }).join("");
};

/** How much of each cell a glyph covers, from 0 to 1, by row then column. */
type Coverage = number[][];

const getGlyphColumns = (glyphName: string): number => {
  if (glyphName === brandGlyphName) return 34;
  return glyphName === mergedGlyphName ? 24 : 16;
};

/** The blank columns between a glyph and its streams. */
const getGlyphMargin = (glyphName: string): number => {
  if (glyphName === brandGlyphName) return 0;
  return glyphName === mergedGlyphName ? 4 : 2;
};

const getGlyphMarkup = (glyphName: string): string =>
  glyphName === mergedGlyphName
    ? mergedGlyphMarkup
    : readIconSource(glyphName)
        .paths.map((pathData) => `<path d="${pathData}"/>`)
        .join("");

type GlyphFit = "canvas" | "contain" | "stretch";

const getGlyphFit = (glyphName: string): GlyphFit => {
  if (glyphName === mergedGlyphName) return "canvas";
  return glyphName === brandGlyphName ? "stretch" : "contain";
};

const readGlyphCoverage = async (
  page: Page,
  glyphName: string,
): Promise<Coverage> => {
  const columns = getGlyphColumns(glyphName);
  await page.setContent(
    `<svg xmlns="http://www.w3.org/2000/svg"><g id="glyph">${getGlyphMarkup(glyphName)}</g></svg>`,
  );
  return page.evaluate(
    ({ canvas, columnsCount: glyphColumns, rows, samples, fit }) => {
      const glyph = document.querySelector<SVGGElement>("#glyph")!;
      const getBox = () => {
        if (fit === "canvas") return { x: 0, y: 0, ...canvas };
        const box = glyph.getBBox();
        if (fit === "stretch") return box;
        const size = Math.max(box.width, box.height);
        return {
          x: box.x - (size - box.width) / 2,
          y: box.y - (size - box.height) / 2,
          width: size,
          height: size,
        };
      };
      const box = getBox();
      const shapes = [
        ...glyph.querySelectorAll<SVGGeometryElement>("path, circle"),
      ].map((shape) => ({
        shape,
        isStroked: getComputedStyle(shape).stroke !== "none",
      }));
      const isInGlyph = (x: number, y: number): boolean => {
        const point = new DOMPoint(x, y);
        return shapes.some(({ shape, isStroked }) =>
          isStroked ? shape.isPointInStroke(point) : shape.isPointInFill(point),
        );
      };
      return Array.from({ length: rows }, (_, row) =>
        Array.from({ length: glyphColumns }, (__, column) => {
          let covered = 0;
          for (let i = 0; i < samples * samples; i++) {
            const cellX = ((i % samples) + 0.5) / samples;
            const cellY = (Math.floor(i / samples) + 0.5) / samples;
            const x = box.x + ((column + cellX) / glyphColumns) * box.width;
            const y = box.y + ((row + cellY) / rows) * box.height;
            if (isInGlyph(x, y)) covered++;
          }
          return covered / (samples * samples);
        }),
      );
    },
    {
      canvas: { width: columns * cellWidth, height },
      columnsCount: columns,
      rows: rowsCount,
      samples: 6,
      fit: getGlyphFit(glyphName),
    },
  );
};

const pickGlyphCharacter = (
  coverage: number,
  random: Random,
): string | undefined => {
  if (coverage > 0.7) return pickCharacter("#%@", random);
  if (coverage > 0.45) return "+";
  if (coverage > 0.2) return ":";
  return undefined;
};

const renderGlyphColumns = (coverage: Coverage, random: Random): string[] =>
  coverage[0]!.map((_, column) =>
    coverage
      .map((cells, row) => {
        const character = pickGlyphCharacter(cells[column]!, random);
        return character ? renderRow([{ column, character }], row) : "";
      })
      .join(""),
  );

const isAnimatedByColumn = (motion: GlyphMotion): boolean =>
  motion === "wave" || motion === "appear";

const renderGlyph = (columns: string[], motion: GlyphMotion): string => {
  if (!isAnimatedByColumn(motion)) {
    return `<g class="${motion}">${columns.join("")}</g>`;
  }
  return columns
    .map((characters, column) =>
      characters
        ? `<g class="${motion}" style="animation-delay:${(column * 0.05).toFixed(2)}s">${characters}</g>`
        : "",
    )
    .join("");
};

interface CreateStyleParams {
  streamColumns: number;
  motions: Set<string>;
}

const createStyle = ({ streamColumns, motions }: CreateStyleParams): string => {
  const streamWidth = streamColumns * cellWidth;
  const moveFrom = `from{transform:translateX(-${streamWidth}px)}`;
  const motionStyles: Record<GlyphMotion | StreamMotion, string> = {
    forward: `.forward{animation:forward 8s steps(${streamColumns}) infinite}@keyframes forward{${moveFrom}to{transform:none}}`,
    backward: `.backward{animation:backward 10s steps(${streamColumns}) infinite}@keyframes backward{to{transform:translateX(-${streamWidth}px)}}`,
    stopping: `.stopping{animation:stopping 4s cubic-bezier(.2,.6,.3,1) both}@keyframes stopping{${moveFrom}to{transform:none}}`,
    typing: `.typing{animation:typing 7s steps(${streamColumns}) infinite}@keyframes typing{from{clip-path:inset(0 100% 0 0)}70%,to{clip-path:inset(0)}}`,
    still: "",
    wave: ".wave{animation:wave 4s linear infinite both}@keyframes wave{0%{opacity:.35}10%,55%{opacity:1}75%,to{opacity:.35}}",
    appear:
      ".appear{animation:appear 1s ease-out both}@keyframes appear{from{opacity:0}}",
    pulse:
      ".pulse{animation:pulse 3s ease-in-out infinite}@keyframes pulse{50%{opacity:.45}}",
    shake: `.shake{animation:shake .6s 1.2s steps(1) 2}@keyframes shake{0%,50%{transform:translateX(-${cellWidth}px)}25%,75%{transform:translateX(${cellWidth}px)}}`,
    write: `.write{animation:write 1.4s steps(1) infinite}@keyframes write{50%{transform:translate(-${cellWidth}px,-${cellHeight / 3}px)}}`,
    blink:
      ".blink{animation:blink 5s steps(1) infinite}.blinking{opacity:0;animation:blinking 5s steps(1) infinite}@keyframes blink{88%,to{opacity:0}94%{opacity:1}}@keyframes blinking{88%{opacity:1}94%,to{opacity:0}}",
  };
  return [
    "<style>",
    "text{font:bold 10px ui-monospace,Menlo,Consolas,monospace}",
    ...Object.entries(motionStyles)
      .filter(([motion]) => motions.has(motion))
      .map(([, style]) => style),
    "@media(prefers-reduced-motion:reduce){*{animation:none!important}}",
    "</style>",
  ].join("");
};

interface RenderFadedStreamParams {
  stream: Stream;
  columns: number;
  side: "incoming" | "outgoing";
  colors: Record<Tone, string>;
  random: Random;
}

const renderFadedStream = ({
  stream,
  columns,
  side,
  colors,
  random,
}: RenderFadedStreamParams): string => {
  const streamWidth = columns * cellWidth;
  const stops =
    side === "incoming"
      ? '<stop stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff"/>'
      : '<stop offset=".5" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>';
  const area = `x="0" y="0" width="${streamWidth}" height="${height}"`;
  const x = side === "incoming" ? 0 : width - streamWidth;
  const characters = renderStream({
    characters: stream.characters,
    columns,
    random,
  });
  return [
    `<linearGradient id="fade-${side}">${stops}</linearGradient>`,
    `<mask id="${side}" maskUnits="userSpaceOnUse" ${area}><rect ${area} fill="url(#fade-${side})"/></mask>`,
    `<g transform="translate(${x})" fill="${colors[stream.tone]}"><g mask="url(#${side})"><g class="${stream.motion}">${characters}</g></g></g>`,
  ].join("");
};

interface BuildAnimationParams {
  scene: Scene;
  coverages: Map<string, Coverage>;
  colors: Record<Tone, string>;
}

const buildAnimation = ({
  scene,
  coverages,
  colors,
}: BuildAnimationParams): string => {
  const { glyphName, blinkGlyphName, glyphMotion, incoming, outgoing } = scene;
  const random = createRandom(7);
  const glyphColumns = getGlyphColumns(glyphName);
  const glyphColumn = (columnsCount - glyphColumns) / 2;
  const streamColumns = glyphColumn - getGlyphMargin(glyphName);
  const streams = [
    { stream: incoming, side: "incoming" as const },
    { stream: outgoing, side: "outgoing" as const },
  ].flatMap(({ stream, side }) =>
    stream
      ? renderFadedStream({
          stream,
          columns: streamColumns,
          side,
          colors,
          random,
        })
      : [],
  );
  const glyph = renderGlyph(
    renderGlyphColumns(coverages.get(glyphName)!, random),
    glyphMotion,
  );
  const blinkGlyph = blinkGlyphName
    ? `<g class="blinking">${renderGlyphColumns(coverages.get(blinkGlyphName)!, random).join("")}</g>`
    : "";

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    createStyle({
      streamColumns,
      motions: new Set(
        [glyphMotion, incoming?.motion, outgoing?.motion].flatMap(
          (motion) => motion ?? [],
        ),
      ),
    }),
    ...streams,
    `<g transform="translate(${glyphColumn * cellWidth})" fill="${colors[scene.glyphTone]}">${glyph}${blinkGlyph}</g>`,
    "</svg>\n",
  ].join("");
};

const readCoverages = async (): Promise<Map<string, Coverage>> => {
  const glyphNames = new Set(
    Object.values(scenes).flatMap(({ glyphName, blinkGlyphName }) =>
      blinkGlyphName ? [glyphName, blinkGlyphName] : [glyphName],
    ),
  );
  const coverages = new Map<string, Coverage>();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const glyphName of glyphNames) {
      coverages.set(glyphName, await readGlyphCoverage(page, glyphName));
    }
  } finally {
    await browser.close();
  }
  return coverages;
};

const coverages = await readCoverages();
mkdirSync(outputDir, { recursive: true });

for (const [name, scene] of Object.entries(scenes)) {
  for (const [theme, colors] of Object.entries(toneColors)) {
    const fileName = `${name}-${theme}.svg`;
    writeFileSync(
      new URL(fileName, outputDir),
      buildAnimation({ scene, coverages, colors }),
    );
    console.log(`  ${fileName}`);
  }
}
