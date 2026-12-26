/**
 * Regenerate the bot logos in packages/reviewflow/logos, and the webapp
 * favicon in packages/webapp/assets.
 *
 * Usage: pnpm --filter @reviewflow/webapp run build:logos
 *
 * The mark is the phosphor `Checks` icon shipped by alouette-icons — the same
 * double checkmark the hand-drawn logos had — and its green is read straight
 * out of the palette [build-theme.ts](build-theme.ts) generates, so a hue
 * change there only has to be followed by a re-run here. The logos belong to
 * the bot, but the brand they are drawn from lives in this package, which is
 * also the only one already depending on alouette-icons and playwright.
 *
 * Two treatments, because the right one depends on where the file is uploaded:
 * `flat` is the bare green mark, for a surface whose background we control;
 * `disc` is the white mark on a filled brand disc, the same composition as
 * alouette's `BrandLogo` in the webapp header, for an avatar slot that crops to
 * a square and is rendered over both light and dark chrome (GitHub App, Slack).
 *
 * Rasterizing goes through playwright's chromium rather than a dedicated svg
 * renderer: it is already installed for the browser tests.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
import type { IconSource } from "./brand-mark.ts";
import {
  brandGlyphName,
  readIconSource,
  readPaletteColor,
} from "./brand-mark.ts";

const logosDir = new URL("../reviewflow/logos/", import.meta.url);
const webappAssetsDir = new URL("./assets/", import.meta.url);

interface BrandColors {
  /** The brand green, as used for a filled surface. */
  green: string;
  /** What stays readable on top of that green. */
  onGreen: string;
}

type Treatment = "disc" | "flat";

interface BuildSvgParams {
  treatment: Treatment;
  /** Share of the canvas the icon box spans, centered. */
  iconRatio: number;
  /** Opaque fill painted edge to edge, or undefined to stay transparent. */
  background: string | undefined;
  size: number;
  icon: IconSource;
  colors: BrandColors;
}

function buildSvg({
  treatment,
  iconRatio,
  background,
  size,
  icon,
  colors,
}: BuildSvgParams): string {
  const [minX, minY, viewWidth, viewHeight] = icon.viewBox
    .split(/\s+/)
    .map(Number) as [number, number, number, number];
  const centerX = minX + viewWidth / 2;
  const centerY = minY + viewHeight / 2;

  const backgroundRect = background
    ? `<rect x="${minX}" y="${minY}" width="${viewWidth}" height="${viewHeight}" fill="${background}"/>`
    : "";
  const disc =
    treatment === "disc"
      ? `<circle cx="${centerX}" cy="${centerY}" r="${Math.min(viewWidth, viewHeight) / 2}" fill="${colors.green}"/>`
      : "";
  const iconFill = treatment === "disc" ? colors.onGreen : colors.green;
  const iconTransform = `translate(${centerX} ${centerY}) scale(${iconRatio}) translate(${-centerX} ${-centerY})`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${icon.viewBox}">`,
    backgroundRect,
    disc,
    `<g transform="${iconTransform}" fill="${iconFill}">`,
    ...icon.paths.map((pathData) => `<path d="${pathData}"/>`),
    "</g>",
    "</svg>",
  ].join("");
}

interface LogoSpec extends Omit<BuildSvgParams, "colors" | "icon"> {
  fileName: string;
  /** Where the file is written, the bot logos folder unless set. */
  outputDir?: URL;
}

// Matching the mark the previous logos drew: it spanned all but a couple of
// pixels of the canvas.
const flatIconRatio = 0.96;
// The disc composition alouette's BrandLogo uses: a 22px icon on a 32px disc.
const discIconRatio = 22 / 32;

const logos: LogoSpec[] = [
  {
    fileName: "reviewflow.png",
    treatment: "flat",
    size: 96,
    background: undefined,
    iconRatio: flatIconRatio,
  },
  {
    fileName: "reviewflow_512.png",
    treatment: "flat",
    size: 512,
    background: undefined,
    iconRatio: flatIconRatio,
  },
  {
    fileName: "reviewflow_white.png",
    treatment: "flat",
    size: 96,
    background: "#ffffff",
    iconRatio: flatIconRatio,
  },
  {
    fileName: "reviewflow_white_512.png",
    treatment: "flat",
    size: 512,
    background: "#ffffff",
    iconRatio: flatIconRatio,
  },
  {
    fileName: "reviewflow_disc.png",
    treatment: "disc",
    size: 96,
    background: undefined,
    iconRatio: discIconRatio,
  },
  // Both app avatars — GitHub App and Slack app — are cropped to a square and
  // shown over light and dark chrome, so they take the disc rather than the
  // flat mark, at 512 because both render far above the old 96px.
  {
    fileName: "reviewflow_github.png",
    treatment: "disc",
    size: 512,
    background: undefined,
    iconRatio: discIconRatio,
  },
  // Editable masters, so a one-off size or a vector embed needs no re-run.
  {
    fileName: "reviewflow.svg",
    treatment: "flat",
    size: 512,
    background: undefined,
    iconRatio: flatIconRatio,
  },
  {
    fileName: "reviewflow_disc.svg",
    treatment: "disc",
    size: 512,
    background: undefined,
    iconRatio: discIconRatio,
  },
  // The webapp favicon (`web.favicon` in app.json), which expo export turns
  // into favicon.ico. A browser tab is light or dark, so it takes the disc.
  {
    fileName: "favicon.png",
    outputDir: webappAssetsDir,
    treatment: "disc",
    size: 512,
    background: undefined,
    iconRatio: discIconRatio,
  },
];

const colors: BrandColors = {
  green: readPaletteColor("light_brand", "enabled"),
  onGreen: readPaletteColor("light_brand", "on-accent"),
};
const icon = readIconSource(brandGlyphName);
console.log(
  `${brandGlyphName}, green ${colors.green} on ${colors.onGreen}, from the webapp brand palette`,
);

const browser = await chromium.launch();

try {
  for (const { fileName, outputDir = logosDir, ...svgParams } of logos) {
    const svg = buildSvg({ ...svgParams, icon, colors });
    const outputUrl = new URL(fileName, outputDir);
    mkdirSync(outputDir, { recursive: true });

    if (fileName.endsWith(".svg")) {
      writeFileSync(outputUrl, `${svg}\n`);
    } else {
      const { size } = svgParams;
      const page = await browser.newPage({
        viewport: { width: size, height: size },
        deviceScaleFactor: 1,
      });
      await page.setContent(
        `<style>html,body{margin:0;padding:0}</style>${svg}`,
      );
      // The svg paints its own background when the spec asks for one, so the
      // page itself never contributes anything opaque.
      writeFileSync(outputUrl, await page.screenshot({ omitBackground: true }));
      await page.close();
    }

    console.log(`  ${fileName}`);
  }
} finally {
  await browser.close();
}
