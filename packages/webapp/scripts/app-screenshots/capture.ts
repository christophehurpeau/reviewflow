/**
 * Regenerates the screenshots of the app shown by the webapp's desktop page, in
 * packages/webapp/public/app-screenshots.
 *
 * Usage: pnpm --filter @reviewflow/webapp run build:app-screenshots [name...]
 *
 * The app's screens are its own stories, rendered headless in a storybook of
 * their own (see storybook/main.ts) on example data: no server, no account, no
 * network. Run it again after a visible change of the app, and look at the
 * result.
 */

import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import process from "node:process";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { Browser, Page } from "playwright";
import { chromium } from "playwright";
import { repositoryArgs } from "./exampleRepository.ts";

const port = 6127;
const storybookUrl = `http://127.0.0.1:${String(port)}`;
const startTimeoutMs = 120_000;
/** the day after the example's last event, for its dates */
const now = new Date("2026-11-06T10:00:00.000Z");
const webpQuality = 82;
const colorModes = ["light", "dark"] as const;

const outputDirectory = new URL(
  "../../public/app-screenshots/",
  import.meta.url,
);
const appDirectory = fileURLToPath(
  new URL("../../../app-expo/", import.meta.url),
);
const storybookConfigDirectory = fileURLToPath(
  new URL("./storybook", import.meta.url),
);

interface Screenshot {
  name: string;
  storyId: string;
  /** css pixels, which the page declares as the size of the image */
  width: number;
  height: number;
  /** what is left out above it, in css pixels */
  top?: number;
  /** brings the story to what is shown */
  prepare: (page: Page) => Promise<void>;
}

const reviewStoryId =
  "components-pull-request-screen--review-checks-passed-story";

const orderForReading = async (page: Page): Promise<void> => {
  await page.getByRole("button", { name: "Order files for reading" }).click();
  await page.getByText("totals-cache.ts").first().waitFor();
};

const screenshots: Screenshot[] = [
  {
    name: "review",
    storyId: reviewStoryId,
    width: 1360,
    height: 1020,
    prepare: orderForReading,
  },
  {
    name: "reading-order",
    storyId: reviewStoryId,
    width: 1360,
    height: 672,
    top: 112,
    prepare: async (page) => {
      await orderForReading(page);
      // the diff is loaded lazily, and is what the outline scrolls
      await page.getByText("Entry point", { exact: true }).waitFor();
      await page.getByRole("treeitem", { name: /\/totals\.ts,/ }).click();
      await page.getByText("every write to the cart").waitFor();
      await page.waitForFunction(
        "document.querySelector('[aria-label^=\"Close packages/cart/src/totals.ts\"]').getBoundingClientRect().top < 300",
      );
      // the title, the tabs and the toolbar pinned above the diff
      await page.addStyleTag({
        content: '[class*="web:sticky web:z-"] { visibility: hidden }',
      });
    },
  },
  {
    name: "repository",
    storyId: "components-repo-sidebar--preview-story",
    width: 320,
    height: 680,
    prepare: async (page) => {
      await page.getByText("Pull requests without a local branch").waitFor();
      // the channel the storybook's own controls set the args through
      await page.evaluate(
        `__STORYBOOK_ADDONS_CHANNEL__.emit("updateStoryArgs", ${JSON.stringify({
          storyId: "components-repo-sidebar--preview-story",
          updatedArgs: repositoryArgs,
        })})`,
      );
      await page.getByText("Finished (2)").waitFor();
    },
  },
  {
    name: "board",
    storyId: "board-pull-request-board--board-story",
    width: 1000,
    height: 940,
    prepare: async (page) => {
      await page.getByText("Requested reviews").waitFor();
    },
  },
];

const waitForStorybook = async (isRunning: () => boolean): Promise<void> => {
  const deadline = Date.now() + startTimeoutMs;
  while (Date.now() < deadline) {
    if (!isRunning()) throw new Error("storybook stopped before it was ready");
    try {
      const response = await fetch(`${storybookUrl}/index.json`);
      if (response.ok) return;
    } catch {
      // not listening yet
    }
    await setTimeout(500);
  }
  throw new Error("storybook did not start");
};

const capture = async (
  browser: Browser,
  { name, storyId, width, height, top = 0, prepare }: Screenshot,
  colorScheme: (typeof colorModes)[number],
): Promise<void> => {
  const context = await browser.newContext({
    viewport: { width, height: top + height },
    deviceScaleFactor: 2,
    colorScheme,
    reducedMotion: "reduce",
    locale: "en-US",
    timezoneId: "UTC",
  });
  const page = await context.newPage();
  await page.clock.setFixedTime(now);
  await page.goto(`${storybookUrl}/iframe.html?id=${storyId}&viewMode=story`);
  await prepare(page);
  await page.evaluate("document.fonts.ready");
  // the pointer and the focus ring are not part of the screen
  await page.mouse.move(0, 0);
  await page.evaluate("document.activeElement?.blur()");
  // the diff's workers highlight the code after it is shown
  await setTimeout(2000);
  const client = await context.newCDPSession(page);
  const { data } = await client.send("Page.captureScreenshot", {
    format: "webp",
    quality: webpQuality,
    clip: { x: 0, y: top, width, height, scale: 1 },
  });
  const file = `${name}-${colorScheme}.webp`;
  const image = Buffer.from(data, "base64");
  await writeFile(new URL(file, outputDirectory), image);
  process.stdout.write(
    `${file} ${String(Math.round(image.length / 1024))} kB\n`,
  );
  await context.close();
};

const asked = process.argv.slice(2);
const captured = screenshots.filter(
  ({ name }) => asked.length === 0 || asked.includes(name),
);
if (captured.length === 0) {
  throw new Error(`No such screenshot: ${asked.join(", ")}`);
}

const storybookPackage = createRequire(import.meta.url).resolve(
  "storybook/package.json",
);
const storybook = spawn(
  process.execPath,
  [
    fileURLToPath(
      new URL("./dist/bin/dispatcher.js", `file://${storybookPackage}`),
    ),
    "dev",
    "--config-dir",
    storybookConfigDirectory,
    "--host",
    "127.0.0.1",
    "--port",
    String(port),
    "--exact-port",
    "--ci",
    "--no-version-updates",
  ],
  // the app's tailwind config and dependencies are its package's
  { cwd: appDirectory, stdio: ["ignore", "ignore", "inherit"] },
);

try {
  await waitForStorybook(() => storybook.exitCode === null);
  await mkdir(outputDirectory, { recursive: true });
  const browser = await chromium.launch();
  try {
    for (const screenshot of captured) {
      for (const colorMode of colorModes) {
        await capture(browser, screenshot, colorMode);
      }
    }
  } finally {
    await browser.close();
  }
} finally {
  storybook.kill();
}
