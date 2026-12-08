#!/usr/bin/env bun
/**
 * Runs the pinned Vibestack spec check (specs-only) with Node 26.
 *
 * The application toolchain stays on Bun and Node 24 (`.mise.toml`). Vibestack
 * refuses to run below Node 26, so this wrapper finds a suitable runtime:
 * `VIBESTACK_NODE`, Node 26+ on PATH, or `mise x node@26`.
 *
 * Usage: bun scripts/spec-check.ts [--frozen]
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const cli = join(root, "tools/vibestack/node_modules/vibestack/dist/spec.js");
const checkArgs = ["check", ...process.argv.slice(2)];

if (!existsSync(cli)) {
  console.error("Vibestack CLI is not installed. Run: bun install --cwd tools/vibestack");
  process.exit(1);
}

const run = (command: string, args: string[]) =>
  spawnSync(command, args, { cwd: root, env: process.env, stdio: "inherit" });

const nodeMajor = (command: string): number | undefined => {
  const result = spawnSync(command, ["-p", "process.versions.node"], {
    cwd: root,
    encoding: "utf8",
  });
  if (result.status !== 0) return undefined;
  return Number.parseInt(result.stdout.trim().split(".")[0] ?? "", 10);
};

const configured = process.env.VIBESTACK_NODE;
if (configured) {
  const result = run(configured, [cli, ...checkArgs]);
  process.exit(result.status ?? 1);
}

if ((nodeMajor("node") ?? 0) >= 26) {
  const result = run("node", [cli, ...checkArgs]);
  process.exit(result.status ?? 1);
}

const mise = spawnSync("mise", ["--version"], { cwd: root, encoding: "utf8" });
if (mise.status === 0) {
  const result = run("mise", ["x", "node@26", "--", "node", cli, ...checkArgs]);
  process.exit(result.status ?? 1);
}

// Fetch the check runtime once through npx. `--prefix` keeps npm away from the
// root package.json, whose Bun overrides npm cannot read.
const npx = spawnSync(
  "npx",
  [
    "--yes",
    "--prefix",
    join(root, "tools/vibestack"),
    "--package=node@26.14.0",
    "--",
    "node",
    cli,
    ...checkArgs,
  ],
  { cwd: root, env: process.env, stdio: "inherit" },
);
if (npx.status !== null) process.exit(npx.status);

console.error(
  [
    "Vibestack needs Node 26 or later, but this shell has an older Node and no mise or npx.",
    "Set VIBESTACK_NODE to a Node 26 binary, for example:",
    "  VIBESTACK_NODE=/path/to/node26/bin/node bun run spec:check",
    "Or install Node 26 with mise (`mise use -g node@26`).",
  ].join("\n"),
);
process.exit(1);
