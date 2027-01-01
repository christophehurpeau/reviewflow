/**
 * Checks the packaged app as it is shipped, in a home, a profile and a port of
 * its own, without a window: `node scripts/smoke.ts [executable]`, the app of
 * dist/ by default. Node alone runs it, with no package installed.
 *
 * `--screenshot=page.png` writes what the page shows.
 */
import { execFileSync, spawn } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer as createHttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import {
  endApp,
  findExecutable,
  processesOf,
  startApp,
  waitFor,
} from "./packagedApp.ts";

const quitTimeoutMs = 20_000;
/** the first check for updates comes 30 s after the start */
const updateTimeoutMs = 60_000;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { screenshot: { type: "string" } },
});

const check = (condition: boolean, message: string): void => {
  if (!condition) throw new Error(message);
  console.log(`ok  ${message}`);
};

const isListening = (port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => {
      resolve(false);
    });
  });

const git = (directory: string, ...args: string[]): string =>
  execFileSync(
    "git",
    [
      "-c",
      "user.name=smoke",
      "-c",
      "user.email=smoke@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd: directory, encoding: "utf8" },
  ).trim();

interface Fixture {
  home: string;
  readingOrder: string;
}

/** A pull request whose files import each other, one of them nested too deep. */
const createFixture = (root: string): Fixture => {
  const checkout = path.join(root, "checkout");
  const home = path.join(root, "home");
  mkdirSync(checkout);
  mkdirSync(home);
  const write = (name: string, content: string): void => {
    writeFileSync(path.join(checkout, name), content);
  };
  git(checkout, "init", "--quiet", "--initial-branch=main");
  git(checkout, "remote", "add", "origin", "https://github.com/octo-org/a.git");
  write("z-helper.ts", "export const one = 1;\n");
  git(checkout, "add", ".");
  git(checkout, "commit", "--quiet", "--message=base");
  const base = git(checkout, "rev-parse", "HEAD");
  write("z-helper.ts", "export const one = 2;\n");
  write(
    "m-main.ts",
    'import { one } from "./z-helper.ts";\nexport const two = one + one;\n',
  );
  const depth = 200_000;
  write(
    "a-deep.ts",
    `export const deep = ${"(".repeat(depth)}1${")".repeat(depth)};\n`,
  );
  git(checkout, "add", ".");
  git(checkout, "commit", "--quiet", "--message=head");
  const head = git(checkout, "rev-parse", "HEAD");
  writeFileSync(
    path.join(home, "config.json"),
    JSON.stringify({ repoPaths: [], repos: { "octo-org/a": checkout } }),
  );
  return {
    home,
    readingOrder: `/api/prs/reading-order?repo=octo-org/a&number=1&head=${head}&base=${base}`,
  };
};

const checkApp = async (
  executable: string,
  root: string,
  { home, readingOrder }: Fixture,
): Promise<void> => {
  const { page, port, profile, pid, startMs } = await startApp(
    executable,
    root,
    home,
  );
  let hasFailed = true;
  try {
    check(true, `the page is shown, ${String(startMs)} ms after the start`);
    if (values.screenshot !== undefined) {
      await sleep(1500);
      await page.screenshot(values.screenshot);
    }

    const answer = (await page.evaluate(
      `fetch(${JSON.stringify(readingOrder)}).then((response) => response.json())`,
    )) as { groups?: { files: { path: string; root: boolean }[] }[] };
    const files = answer.groups?.flatMap((group) => group.files) ?? [];
    const order = files.map((file) => file.path);
    check(
      order.length === 3 &&
        order.indexOf("m-main.ts") < order.indexOf("z-helper.ts"),
      `the files are parsed, and one which crashes the parser is survived: ${order.join(", ")}`,
    );
    check(
      files.find((file) => file.path === "z-helper.ts")?.root === false,
      "the import between two files is read",
    );
    await waitFor("the parsers end", quitTimeoutMs, () =>
      processesOf(profile).filter(({ command }) =>
        command.includes("utility-sub-type=node.mojom.NodeService"),
      ).length <= 1
        ? true
        : null,
    );
    check(true, "no parser outlives the reading");

    const tools = (await page.evaluate(
      'fetch("/api/tools/status").then((response) => response.json())',
    )) as { gh: string; git: string };
    check(
      tools.git === "ready" && tools.gh === "missing",
      "git is found, and gh is told missing as asked",
    );

    check(
      (await page.evaluate("reviewflowDesktop.platform")) === process.platform,
      "the page knows the system",
    );
    check(
      (await page.evaluate("reviewflowDesktop.getUpdate()")) === null,
      "no update is offered",
    );
    check(
      (await page.evaluate(
        "typeof require + typeof globalThis.process?.versions",
      )) === "undefinedundefined",
      "the page reaches nothing of node",
    );

    // Windows has no signal to quit, and quits with its last window
    if (process.platform === "win32") {
      await page.evaluate("setTimeout(() => window.close(), 100)");
    } else process.kill(pid, "SIGTERM");
    page.close();
    await waitFor("the app quits", quitTimeoutMs, () =>
      processesOf(profile).length === 0 ? true : null,
    );
    check(!(await isListening(port)), "quitting leaves no process");
    hasFailed = false;
  } finally {
    page.close();
    endApp(profile, hasFailed);
  }
};

/**
 * The button of an update, on macOS without a certificate: nothing is
 * downloaded there. A copy of the app looks for its updates here.
 */
const checkUpdateButton = async (
  executable: string,
  root: string,
  home: string,
): Promise<void> => {
  const source = path.join(executable, "../../..");
  const { stderr } = await new Promise<{ stderr: string }>((resolve) => {
    const child = spawn("codesign", ["-dv", source]);
    let text = "";
    child.stderr.on("data", (data: Buffer) => {
      text += data.toString();
    });
    child.once("close", () => {
      resolve({ stderr: text });
    });
  });
  if (!stderr.includes("Signature=adhoc")) {
    console.log("--  the update button is not checked: the app is signed");
    return;
  }
  const feed = createHttpServer((_request, response) => {
    response.end(
      `version: 99.0.0\nfiles:\n  - url: a.zip\n    sha512: ${"a".repeat(86)}==\n    size: 1\nreleaseDate: '2030-01-01T00:00:00.000Z'\n`,
    );
  });
  await new Promise<void>((resolve) => {
    feed.listen(0, "127.0.0.1", resolve);
  });
  const { port } = feed.address() as AddressInfo;
  const copy = path.join(root, "reviewflow.app");
  cpSync(source, copy, { recursive: true, verbatimSymlinks: true });
  writeFileSync(
    path.join(copy, "Contents/Resources/app-update.yml"),
    `provider: generic\nurl: http://127.0.0.1:${String(port)}\nupdaterCacheDirName: reviewflow-smoke-updater\n`,
  );
  execFileSync("codesign", ["--force", "--sign", "-", copy], {
    stdio: "ignore",
  });
  const { page, profile } = await startApp(
    path.join(copy, "Contents/MacOS/reviewflow"),
    root,
    home,
  );
  let hasFailed = true;
  try {
    await waitFor("the page offers the update", updateTimeoutMs, async () =>
      (await page.evaluate(
        'document.body.innerText.includes("Download 99.0.0")',
      )) === true
        ? true
        : null,
    );
    check(true, "the page offers an update");
    if (values.screenshot !== undefined) {
      await page.screenshot(
        values.screenshot.replace(/(\.png)?$/, "-update$1"),
      );
    }
    hasFailed = false;
  } finally {
    page.close();
    endApp(profile, hasFailed);
    feed.close();
  }
};

// the short names of Windows are not those its processes are given
const root = realpathSync.native(
  mkdtempSync(path.join(tmpdir(), "reviewflow-smoke-")),
);
try {
  const executable = path.resolve(positionals[0] ?? findExecutable());
  if (!existsSync(executable)) {
    throw new Error(`No app to check: ${executable}`);
  }
  const fixture = createFixture(root);
  await checkApp(executable, root, fixture);
  if (process.platform === "darwin") {
    await checkUpdateButton(executable, root, fixture.home);
  }
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  rmSync(root, { recursive: true, force: true, maxRetries: 10 });
}
