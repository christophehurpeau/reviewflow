/**
 * The icons of the app, from the mark of the bot's logo: on a rounded square
 * for macOS, whose grid it follows, and on its disc elsewhere. Run again when
 * the logo changes; the png files are committed.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const size = 1024;
/** the folders of the icon themes of Linux */
const linuxSizes = [16, 24, 32, 48, 64, 128, 256, 512];
const root = path.join(import.meta.dirname, "..");
const assets = path.join(root, "assets");

const disc = readFileSync(
  path.join(root, "../reviewflow/logos/reviewflow_disc.svg"),
  "utf8",
);
const green = /<circle[^>]* fill="(#[\da-f]{6})"/.exec(disc)?.[1];
const mark = /<g [^>]*>(.*)<\/g>/.exec(disc)?.[1];
if (!green || !mark) throw new Error("The logo of the bot is not as expected");

const markScale = 2.35;
/** its square fills the canvas, where the one below leaves the margins of the grid */
const composedMarkScale = (markScale * 1024) / 824;
const roundedSquare = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="light" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.16"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.1"/>
    </linearGradient>
  </defs>
  <rect x="100" y="100" width="824" height="824" rx="185" fill="${green}"/>
  <rect x="100" y="100" width="824" height="824" rx="185" fill="url(#light)"/>
  <g transform="translate(512 512) scale(${markScale}) translate(-128 -128)" fill="#ffffff">${mark}</g>
</svg>`;

/** For Icon Composer: macOS draws the square, and lights the mark. */
const composed = path.join(assets, "icon.icon");
mkdirSync(path.join(composed, "Assets"), { recursive: true });
writeFileSync(
  path.join(composed, "Assets/mark.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><g transform="translate(512 512) scale(${composedMarkScale}) translate(-128 -128)" fill="#ffffff">${mark}</g></svg>\n`,
);
const greenChannels = [1, 3, 5].map((at) =>
  (Number.parseInt(green.slice(at, at + 2), 16) / 255).toFixed(5),
);
writeFileSync(
  path.join(composed, "icon.json"),
  `${JSON.stringify(
    {
      fill: { "automatic-gradient": `srgb:${greenChannels.join(",")},1.00000` },
      groups: [
        {
          layers: [{ "image-name": "mark.svg", name: "mark" }],
          shadow: { kind: "neutral", opacity: 0.5 },
          translucency: { enabled: false, value: 0.5 },
        },
      ],
      "supported-platforms": { squares: ["macOS"] },
    },
    null,
    2,
  )}\n`,
);

const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
  });
  const draw = async (
    svg: string,
    name: string,
    width = size,
  ): Promise<void> => {
    await page.setContent(
      `<style>body{margin:0}svg{display:block;width:${width}px;height:${width}px}</style>${svg}`,
    );
    writeFileSync(
      path.join(assets, name),
      await page.screenshot({
        omitBackground: true,
        clip: { x: 0, y: 0, width, height: width },
      }),
    );
  };
  mkdirSync(path.join(assets, "icons"), { recursive: true });
  await draw(roundedSquare, "icon-mac.png");
  await draw(disc, "icon.png");
  for (const width of linuxSizes) {
    await draw(disc, `icons/${width}x${width}.png`, width);
  }
} finally {
  await browser.close();
}
