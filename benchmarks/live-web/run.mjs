// FILE: benchmarks/live-web/run.mjs
// Purpose: Opt-in live-web browsing benchmark over curated public pages.
// Layer: Benchmark harness (not application code)
//
// It drives the same BetterWright engine that Fhra's desktop `browser_*` tools
// wrap, with a fresh temporary browser home. It never touches the operator's
// Fhra data directory, cookies, or profile. Network access is the point of this
// benchmark, so it is skipped unless FHRA_LIVE_WEB_BENCH=1 is set.

import { createRequire } from "node:module";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const requireDesktop = createRequire(path.join(repoRoot, "apps/desktop/package.json"));

const TASKS = [
  {
    id: "example-title",
    url: "https://example.com/",
    description: "Open example.com and read its title and visible body text.",
    snippet: `await page.goto("https://example.com/", { waitUntil: "domcontentloaded" });
return {
  title: await page.title(),
  body: await page.evaluate(() => document.body.innerText.slice(0, 500)),
};`,
    verify: (evidence) =>
      typeof evidence === "object" &&
      evidence !== null &&
      evidence.title === "Example Domain" &&
      evidence.body.includes("documentation"),
  },
  {
    id: "wikipedia-article",
    url: "https://en.wikipedia.org/wiki/OpenAI",
    description: "Open the OpenAI Wikipedia article and read the article title and first heading.",
    snippet: `await page.goto("https://en.wikipedia.org/wiki/OpenAI", {
  waitUntil: "domcontentloaded",
});
return {
  pageTitle: await page.title(),
  heading: (await page.locator("h1#firstHeading").innerText()).trim(),
};`,
    verify: (evidence) =>
      typeof evidence === "object" &&
      evidence !== null &&
      evidence.heading === "OpenAI" &&
      evidence.pageTitle.includes("OpenAI"),
  },
  {
    id: "mdn-array",
    url: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array",
    description: "Open MDN's Array reference and read its heading and first code sample.",
    snippet: `await page.goto(
  "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array",
  { waitUntil: "domcontentloaded" },
);
return {
  title: await page.title(),
  heading: (await page.locator("h1").first().innerText()).trim(),
  hasExample: (await page.locator("pre code").count()) > 0,
};`,
    verify: (evidence) =>
      typeof evidence === "object" &&
      evidence !== null &&
      evidence.heading === "Array" &&
      evidence.hasExample === true,
  },
  {
    id: "github-public-repo",
    url: "https://github.com/oven-sh/bun",
    description: "Open a public GitHub repository page and read its title and repository name.",
    snippet: `await page.goto("https://github.com/oven-sh/bun", {
  waitUntil: "domcontentloaded",
});
return {
  title: await page.title(),
  repository:
    (await page
      .locator('meta[name="octolytics-dimension-repository_nwo"]')
      .getAttribute("content")
      .catch(() => null)) ?? null,
};`,
    verify: (evidence) =>
      typeof evidence === "object" &&
      evidence !== null &&
      evidence.title.includes("bun") &&
      (evidence.repository === null || evidence.repository === "oven-sh/bun"),
  },
];

const { values } = parseArgs({
  options: {
    task: { type: "string" },
    runs: { type: "string" },
    out: { type: "string" },
    home: { type: "string" },
    executable: { type: "string" },
    "self-check": { type: "boolean", default: false },
  },
  strict: true,
});

function selectTasks() {
  if (!values.task) return TASKS;
  const selected = TASKS.filter((task) => task.id === values.task);
  if (selected.length === 0) {
    throw new Error(`Unknown --task. Known tasks: ${TASKS.map((task) => task.id).join(", ")}`);
  }
  return selected;
}

function parseRuns() {
  if (values.runs === undefined) return 1;
  const runs = Number(values.runs);
  if (!Number.isSafeInteger(runs) || runs < 1 || runs > 3) {
    throw new Error("Invalid --runs: expected 1 to 3");
  }
  return runs;
}

/** Structural validation only: no browser is launched and no network is used. */
function selfCheck() {
  const problems = [];
  const ids = new Set();
  for (const task of TASKS) {
    if (ids.has(task.id)) problems.push(`duplicate task id: ${task.id}`);
    ids.add(task.id);
    let url;
    try {
      url = new URL(task.url);
    } catch {
      problems.push(`${task.id}: invalid URL`);
      continue;
    }
    if (url.protocol !== "https:") problems.push(`${task.id}: only https URLs are allowed`);
    if (typeof task.snippet !== "string" || !task.snippet.includes("return")) {
      problems.push(`${task.id}: snippet must return evidence`);
    }
    if (typeof task.verify !== "function") problems.push(`${task.id}: missing verify()`);
  }
  if (problems.length > 0) {
    console.error(problems.join("\n"));
    process.exitCode = 1;
    return;
  }
  console.info(
    JSON.stringify(
      {
        status: "ok",
        tasks: TASKS.map(({ id, url }) => ({ id, url })),
        note: "structural self-check only; set FHRA_LIVE_WEB_BENCH=1 to run live",
      },
      null,
      2,
    ),
  );
}

async function runTask(browser, task, run) {
  const session = `${task.id}-${run}`;
  const startedAt = performance.now();
  try {
    const envelope = await browser.run(task.snippet, {
      session,
      timeout: 90_000,
      automaticUI: false,
    });
    const durationMs = Math.round(performance.now() - startedAt);
    if (!envelope.ok) {
      return { task: task.id, run, url: task.url, ok: false, durationMs, error: envelope.error };
    }
    const evidence = envelope.result;
    let verified = false;
    let verifyError = null;
    try {
      verified = task.verify(evidence) === true;
    } catch (cause) {
      verifyError = cause instanceof Error ? cause.message : String(cause);
    }
    return {
      task: task.id,
      run,
      url: task.url,
      ok: verified,
      durationMs,
      evidence,
      ...(verifyError ? { verifyError } : {}),
    };
  } catch (cause) {
    return {
      task: task.id,
      run,
      url: task.url,
      ok: false,
      durationMs: Math.round(performance.now() - startedAt),
      error: cause instanceof Error ? cause.message : String(cause),
    };
  } finally {
    await browser.closeSession(session).catch(() => undefined);
  }
}

function toMarkdown(summary) {
  const lines = [
    "# Live-web benchmark",
    "",
    `- Started: ${summary.startedAt}`,
    `- Engine: BetterWright ${summary.betterwrightVersion} (one temporary browser home per run)`,
    `- Runs per task: ${summary.runsPerTask}`,
    `- Passed: ${summary.passed}/${summary.total}`,
    "",
    "| Task | Run | Result | Duration | URL |",
    "| --- | ---: | --- | ---: | --- |",
    ...summary.results.map(
      (result) =>
        `| ${result.task} | ${result.run} | ${result.ok ? "pass" : "fail"} | ${result.durationMs} ms | ${result.url} |`,
    ),
    "",
    "Failures are expected sometimes: these pages are live and can rate-limit,",
    "change layout, or require a cookie banner. Re-run before treating a failure",
    "as a regression.",
    "",
  ];
  return lines.join("\n");
}

async function main() {
  if (values["self-check"]) {
    selfCheck();
    return;
  }
  if (process.env.FHRA_LIVE_WEB_BENCH !== "1") {
    console.info(
      JSON.stringify({
        status: "skipped",
        reason: "Live-web benchmark is opt-in; set FHRA_LIVE_WEB_BENCH=1 to run it.",
      }),
    );
    return;
  }

  const runs = parseRuns();
  const { BetterWright } = requireDesktop("betterwright");
  const startedAt = new Date().toISOString();
  const sharedHome = values.home
    ? path.resolve(values.home)
    : await mkdtemp(path.join(tmpdir(), "fhra-live-web-bench-"));
  const provider = values.executable
    ? { executablePath: path.resolve(values.executable) }
    : undefined;
  const browser = new BetterWright({
    home: sharedHome,
    headless: true,
    ...(provider ? { provider } : {}),
  });
  const results = [];
  try {
    for (let run = 1; run <= runs; run += 1) {
      for (const task of selectTasks()) {
        console.info(`[live-web] ${task.id} run ${run}/${runs}`);
        results.push(await runTask(browser, task, run));
      }
    }
  } finally {
    await browser.close().catch(() => undefined);
    if (!values.home) await rm(sharedHome, { recursive: true, force: true });
  }

  const summary = {
    status: results.every((result) => result.ok) ? "passed" : "failed",
    startedAt,
    betterwrightVersion: requireDesktop("./package.json").dependencies.betterwright,
    runsPerTask: runs,
    total: results.length,
    passed: results.filter((result) => result.ok).length,
    results,
  };
  const outDir = path.resolve(values.out ?? path.join(here, "results"));
  await mkdir(outDir, { recursive: true });
  const stamp = startedAt.replace(/[:.]/g, "-");
  const jsonPath = path.join(outDir, `live-web-${stamp}.json`);
  const markdownPath = path.join(outDir, `live-web-${stamp}.md`);
  await writeFile(jsonPath, `${JSON.stringify(summary, null, 2)}\n`, { mode: 0o600 });
  await writeFile(markdownPath, toMarkdown(summary), { mode: 0o600 });
  console.info(JSON.stringify({ ...summary, results: undefined, jsonPath, markdownPath }, null, 2));
  if (summary.status !== "passed") process.exitCode = 1;
}

await main();
