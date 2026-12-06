# Live-web benchmark

Opt-in benchmark for browsing real public pages through the same BetterWright
engine that Fhra's desktop `browser_*` tools wrap. It is not part of the CI path:
it needs the public internet, so it is skipped unless `FHRA_LIVE_WEB_BENCH=1` is
set.

```sh
FHRA_LIVE_WEB_BENCH=1 bun benchmarks/live-web/run.mjs
```

Options:

| Flag                  | Meaning                                                                                                                     |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `--task <id>`         | Run one curated task.                                                                                                       |
| `--runs <1-3>`        | Repeat each task. Default 1.                                                                                                |
| `--out <dir>`         | Result directory. Default `benchmarks/live-web/results/`.                                                                   |
| `--home <dir>`        | Reuse a BetterWright home (keeps the downloaded browser between runs). Default: a fresh temporary home, deleted afterwards. |
| `--executable <path>` | Use a local Chromium/Chrome binary instead of the managed BetterChromium build.                                             |
| `--self-check`        | Validate the task catalog without launching a browser or using the network.                                                 |

The benchmark needs a browser. Either install the managed build once
(`bunx betterwright setup`, run from `apps/desktop`) or pass an existing binary
with `--executable`. The first live run also downloads ad-block filter lists.

Each run uses one BetterWright home under the OS temp directory (or `--home`),
launches headless, and deletes a temporary home afterwards. It never opens the operator's
Fhra data directory, profile, cookies, or credentials. Every task navigates to
one curated `https` page, reads visible evidence, and passes only when that
evidence matches the task's assertion.

Output is written as JSON and Markdown with per-task duration, pass/fail, and the
captured evidence. Results are local artifacts and are git-ignored.

## Scope

- This measures the browser engine and page-reading path, not a provider model's
  end-to-end agent loop.
- Agent-level, packaged-app browser tasks live in
  [scripts/computer-use-fixtures/packaged-browser-benchmark.md](../../scripts/computer-use-fixtures/packaged-browser-benchmark.md).
- Public pages change. Re-run before treating a single failure as a regression.
