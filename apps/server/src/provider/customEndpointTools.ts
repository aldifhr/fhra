// FILE: customEndpointTools.ts
// Purpose: Workspace tools for a custom endpoint turn (read, grep, glob, write,
//          edit, apply_patch, bash, webfetch). The definitions are advertised
//          only when the session's runtime and sandbox policy allow the tool;
//          every path stays inside the workspace.
// Layer: Server provider support (in-process; bash runs through the shared process runner)
// Exports: CustomEndpointToolHost, CustomEndpointToolCall, BackgroundShell,
//          BackgroundShellRegistry, customEndpointToolDefinitions,
//          executeCustomEndpointTool, endpointToolApproval, globToRegExp, webfetchUrl

import crypto from "node:crypto";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { lookup } from "node:dns/promises";
import { mkdir, open, readdir, realpath, rename, stat, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type { ProviderSandboxMode, RuntimeMode } from "@fhra/contracts";
import { spawnProcess } from "@fhra/shared/processRuntime";
import { resolveLoginShell } from "@fhra/shared/shell";
import type { UniversalToolDefinition } from "@fhra/shared/universalToolCalling";

import { signalOwnedChildProcess } from "../platform/processTreeController.ts";
import { runProcess } from "../processRunner.ts";

export interface CustomEndpointToolHost {
  /** The session workspace; every file tool resolves inside it. */
  readonly cwd: string;
  readonly runtimeMode: RuntimeMode;
  readonly sandboxMode?: ProviderSandboxMode | undefined;
  /** Background commands owned by this session; stopped when the session stops. */
  readonly shells?: BackgroundShellRegistry | undefined;
}

export interface CustomEndpointToolCall {
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
  readonly signal?: AbortSignal | undefined;
  /**
   * Set by the adapter once the session policy or a human approval allowed
   * this exact call. The executor refuses a call that still needs approval.
   */
  readonly approved?: boolean | undefined;
}

const READ_MAX_LINES = 2_000;
const READ_MAX_BYTES = 256 * 1024;
const BASH_DEFAULT_TIMEOUT_MS = 120_000;
const BASH_MAX_TIMEOUT_MS = 600_000;
const BASH_MAX_OUTPUT_BYTES = 4 * 1024 * 1024;
const TOOL_RESULT_MAX_CHARS = 30_000;
const SEARCH_DEFAULT_LIMIT = 100;
const SEARCH_MAX_LIMIT = 1_000;
const GREP_MAX_FILE_BYTES = 2 * 1024 * 1024;
const GREP_MAX_LINE_CHARS = 400;
const EDIT_MAX_FILE_BYTES = 10 * 1024 * 1024;
const WEBFETCH_MAX_BYTES = 2 * 1024 * 1024;
const WEBFETCH_MAX_REDIRECTS = 5;
const WEBFETCH_DEFAULT_TIMEOUT_SECONDS = 30;
const WEBFETCH_MAX_TIMEOUT_SECONDS = 120;
const BACKGROUND_OUTPUT_MAX_CHARS = 1_000_000;
const MAX_BACKGROUND_SHELLS = 32;
const BACKGROUND_DEFAULT_WAIT_MS = 200;
const BACKGROUND_MAX_WAIT_MS = 30_000;

/** One command a session started in the background, with the output read so far. */
export interface BackgroundShell {
  readonly id: string;
  readonly child: ChildProcessWithoutNullStreams;
  output: string;
  outputTruncated: boolean;
  readOffset: number;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  running: boolean;
}

/**
 * Background commands belong to one provider session: `bash_output` addresses
 * them by id, and stopping the session stops every command it started.
 */
export class BackgroundShellRegistry {
  private readonly shells = new Map<string, BackgroundShell>();

  add(shell: BackgroundShell): void {
    if (this.shells.size >= MAX_BACKGROUND_SHELLS) {
      const evictable = [...this.shells.values()].find((candidate) => !candidate.running);
      if (evictable === undefined) {
        throw new Error(`At most ${MAX_BACKGROUND_SHELLS} background commands can run at once.`);
      }
      this.shells.delete(evictable.id);
    }
    this.shells.set(shell.id, shell);
  }

  get(id: string): BackgroundShell | undefined {
    return this.shells.get(id);
  }

  stopAll(): void {
    for (const shell of this.shells.values()) {
      if (shell.running) signalOwnedChildProcess(shell.child, "SIGKILL");
    }
    this.shells.clear();
  }
}

/** Directories a workspace search never descends into. */
const WALK_IGNORED_DIRECTORIES = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "coverage",
  ".next",
  ".turbo",
  ".cache",
  ".venv",
  "venv",
  "target",
]);

/** Workspace edits need a mode that does not stop for approval Fhra cannot ask here. */
function workspaceWritesAllowed(host: CustomEndpointToolHost): boolean {
  return host.sandboxMode !== "read-only";
}

/**
 * A shell cannot be sandboxed by Fhra's in-process tools, so a read-only
 * session never gets one; anything wider runs only with per-call approval.
 */
function shellAllowed(host: CustomEndpointToolHost): boolean {
  return host.sandboxMode !== "read-only";
}

export type EndpointToolApproval = "never" | "ask";

/**
 * The single approval policy: whether this tool call needs a human decision
 * before it runs. The adapter asks, and the executor refuses an unapproved
 * call, so both read this one function.
 */
export function endpointToolApproval(
  host: CustomEndpointToolHost,
  toolName: string,
): EndpointToolApproval {
  if (host.runtimeMode === "full-access") return "never";
  switch (toolName) {
    case "write":
    case "edit":
    case "apply_patch":
      return host.runtimeMode === "approval-required" ? "ask" : "never";
    case "bash":
    case "webfetch":
      return "ask";
    default:
      return "never";
  }
}

const READ_TOOL: UniversalToolDefinition = {
  name: "read",
  description:
    "Read a file or directory inside the workspace. Text lines are prefixed with their 1-based line number. Use offset and limit to page through large files.",
  readOnly: true,
  inputSchema: {
    type: "object",
    properties: {
      path: { type: "string", description: "File or directory to read, relative to the workspace" },
      offset: { type: "integer", description: "1-based line or directory entry to start from" },
      limit: {
        type: "integer",
        description: `Maximum entries to return (default and cap ${READ_MAX_LINES})`,
      },
    },
    required: ["path"],
  },
};

const GREP_TOOL: UniversalToolDefinition = {
  name: "grep",
  description:
    "Search file contents inside the workspace with a regular expression or literal text. Returns matching lines as path:line: text. Use include to filter files.",
  readOnly: true,
  inputSchema: {
    type: "object",
    properties: {
      pattern: { type: "string", description: "Regular expression or literal text to match" },
      path: { type: "string", description: "File or directory to search (default: workspace)" },
      include: {
        type: "string",
        description: 'Glob filter for files, e.g. "*.ts" or "*.{ts,tsx}"',
      },
      literal: { type: "boolean", description: "Treat pattern as exact text (default false)" },
      caseSensitive: { type: "boolean", description: "Case-sensitive matching (default true)" },
      limit: {
        type: "integer",
        description: `Maximum matching lines (default ${SEARCH_DEFAULT_LIMIT})`,
      },
    },
    required: ["pattern"],
  },
};

const GLOB_TOOL: UniversalToolDefinition = {
  name: "glob",
  description:
    'Find files by path inside the workspace using a glob pattern, e.g. "**/*.ts" or "src/**/*.tsx".',
  readOnly: true,
  inputSchema: {
    type: "object",
    properties: {
      pattern: { type: "string", description: "Glob pattern to match file paths against" },
      path: { type: "string", description: "Directory to search (default: workspace)" },
      hidden: {
        type: "boolean",
        description: "Include hidden files and directories (default false)",
      },
      limit: {
        type: "integer",
        description: `Maximum files to return (default ${SEARCH_DEFAULT_LIMIT})`,
      },
    },
    required: ["pattern"],
  },
};

const WRITE_TOOL: UniversalToolDefinition = {
  name: "write",
  description:
    "Write a file inside the workspace, creating parent directories. Overwrites the file when it exists.",
  inputSchema: {
    type: "object",
    properties: {
      path: { type: "string", description: "File to write, relative to the workspace" },
      content: { type: "string", description: "Full file content" },
    },
    required: ["path", "content"],
  },
};

const EDIT_TOOL: UniversalToolDefinition = {
  name: "edit",
  description:
    "Replace exact text in a workspace file. oldString must match exactly once unless replaceAll is true.",
  inputSchema: {
    type: "object",
    properties: {
      path: { type: "string", description: "File to edit, relative to the workspace" },
      oldString: { type: "string", description: "Exact text to find" },
      newString: { type: "string", description: "Replacement text; must differ from oldString" },
      replaceAll: { type: "boolean", description: "Replace every occurrence (default false)" },
    },
    required: ["path", "oldString", "newString"],
  },
};

const APPLY_PATCH_TOOL: UniversalToolDefinition = {
  name: "apply_patch",
  description: [
    "Apply a multi-file patch. Wrap it in `*** Begin Patch` and `*** End Patch`.",
    "Start each operation with `*** Add File: <path>` (every content line prefixed with `+`),",
    "`*** Delete File: <path>`, or `*** Update File: <path>` (optional `*** Move to: <path>`,",
    "then `@@ [context]` hunks with space/`-`/`+` line prefixes).",
  ].join(" "),
  inputSchema: {
    type: "object",
    properties: {
      patchText: { type: "string", description: "The full patch text" },
    },
    required: ["patchText"],
  },
};

const BASH_TOOL: UniversalToolDefinition = {
  name: "bash",
  description:
    "Run a shell command in the workspace and return its combined output. A command that exceeds its timeout is stopped and the timeout is reported. With background true it returns immediately and its output is read with bash_output.",
  inputSchema: {
    type: "object",
    properties: {
      command: { type: "string", description: "Shell command to execute" },
      workdir: {
        type: "string",
        description: "Working directory (defaults to the workspace root)",
      },
      timeout: {
        type: "integer",
        description: "Timeout in milliseconds (default 120000, max 600000)",
      },
      background: {
        type: "boolean",
        description: "Start the command in the background and return its shell id",
      },
    },
    required: ["command"],
  },
};

const BASH_OUTPUT_TOOL: UniversalToolDefinition = {
  name: "bash_output",
  description:
    "Read new output from a background bash command. Optionally write to its stdin, wait for more output, or stop it.",
  inputSchema: {
    type: "object",
    properties: {
      shellId: {
        type: "string",
        description: "The shell id returned by bash with background true",
      },
      input: { type: "string", description: "Text written to the command's stdin as-is" },
      waitMs: {
        type: "integer",
        description: `Milliseconds to wait for output or exit (default ${BACKGROUND_DEFAULT_WAIT_MS}, max ${BACKGROUND_MAX_WAIT_MS})`,
      },
      stop: { type: "boolean", description: "Stop the command" },
    },
    required: ["shellId"],
  },
};

const WEBFETCH_TOOL: UniversalToolDefinition = {
  name: "webfetch",
  description:
    "Fetch an HTTP or HTTPS URL and return it as text. Markdown is the default for HTML pages. Private and loopback addresses are refused.",
  readOnly: true,
  inputSchema: {
    type: "object",
    properties: {
      url: { type: "string", description: "The HTTP or HTTPS URL to fetch" },
      format: {
        type: "string",
        enum: ["markdown", "text", "html"],
        description: "How to return HTML content (default markdown)",
      },
      timeout: {
        type: "integer",
        description: `Timeout in seconds (default ${WEBFETCH_DEFAULT_TIMEOUT_SECONDS}, max ${WEBFETCH_MAX_TIMEOUT_SECONDS})`,
      },
    },
    required: ["url"],
  },
};

/** The tools this session may call, in the order they are offered to the model. */
export function customEndpointToolDefinitions(
  host: CustomEndpointToolHost,
): ReadonlyArray<UniversalToolDefinition> {
  // Without a workspace every file path would resolve against the server's own
  // directory, so the session gets no tools at all.
  if (!host.cwd) return [];
  const tools: UniversalToolDefinition[] = [READ_TOOL, GREP_TOOL, GLOB_TOOL];
  if (workspaceWritesAllowed(host)) {
    tools.push(WRITE_TOOL, EDIT_TOOL, APPLY_PATCH_TOOL);
  }
  if (shellAllowed(host)) {
    tools.push(BASH_TOOL, BASH_OUTPUT_TOOL);
  }
  tools.push(WEBFETCH_TOOL);
  return tools;
}

function stringArg(args: Readonly<Record<string, unknown>>, name: string): string {
  const value = args[name];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${name} must be a non-empty string.`);
  }
  return value;
}

function optionalStringArg(
  args: Readonly<Record<string, unknown>>,
  name: string,
): string | undefined {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new Error(`${name} must be a string.`);
  return value;
}

function optionalNumberArg(
  args: Readonly<Record<string, unknown>>,
  name: string,
): number | undefined {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${name} must be a number.`);
  }
  return value;
}

function optionalBooleanArg(args: Readonly<Record<string, unknown>>, name: string): boolean {
  const value = args[name];
  if (value === undefined || value === null) return false;
  if (typeof value !== "boolean") throw new Error(`${name} must be a boolean.`);
  return value;
}

function boundedInteger(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const requested = value === undefined ? fallback : Math.trunc(value);
  return Math.min(max, Math.max(min, requested));
}

function errorMessage(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

/** realpath of the nearest existing ancestor, re-joined with the missing suffix. */
async function realpathNearestExisting(input: string): Promise<string> {
  const missing: string[] = [];
  let candidate = path.resolve(input);
  while (true) {
    try {
      const real = await realpath(candidate);
      return missing.length === 0 ? real : path.join(real, ...missing);
    } catch {
      const parent = path.dirname(candidate);
      if (parent === candidate) return path.resolve(input);
      missing.unshift(path.basename(candidate));
      candidate = parent;
    }
  }
}

/**
 * Canonicalizes the workspace root and the requested path, refusing anything
 * that resolves outside the workspace even through a symlink.
 */
async function resolveWorkspacePath(cwd: string, requested: string): Promise<string> {
  const root = await realpathNearestExisting(cwd);
  const absolute = path.resolve(root, requested);
  const relative = path.relative(root, absolute);
  if (relative.startsWith(`..${path.sep}`) || relative === ".." || path.isAbsolute(relative)) {
    throw new Error(`Path is outside the workspace: ${requested}`);
  }
  const resolved = await realpathNearestExisting(absolute);
  const resolvedRelative = path.relative(root, resolved);
  if (
    resolvedRelative.startsWith(`..${path.sep}`) ||
    resolvedRelative === ".." ||
    path.isAbsolute(resolvedRelative)
  ) {
    throw new Error(`Path is outside the workspace: ${requested}`);
  }
  return resolved;
}

function toPosixRelative(root: string, target: string): string {
  return path.relative(root, target).split(path.sep).join("/");
}

/** Reads a whole text file within a size bound; null for oversized or binary files. */
async function readTextFile(target: string, maxBytes: number): Promise<string | null> {
  const handle = await open(target, "r");
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > maxBytes) return null;
    const buffer = Buffer.alloc(info.size);
    const read = await handle.read(buffer, 0, info.size, 0);
    const bytes = buffer.subarray(0, read.bytesRead);
    if (bytes.subarray(0, 8_000).includes(0)) return null;
    return bytes.toString("utf8");
  } finally {
    await handle.close();
  }
}

async function readTool(
  host: CustomEndpointToolHost,
  args: Readonly<Record<string, unknown>>,
): Promise<string> {
  const requested = stringArg(args, "path");
  const offset = Math.max(1, Math.trunc(optionalNumberArg(args, "offset") ?? 1));
  const limit = Math.min(
    READ_MAX_LINES,
    Math.max(1, Math.trunc(optionalNumberArg(args, "limit") ?? READ_MAX_LINES)),
  );
  const target = await resolveWorkspacePath(host.cwd, requested);
  const info = await stat(target);
  if (info.isDirectory()) {
    const entries = (await readdir(target, { withFileTypes: true }))
      .toSorted((left, right) => left.name.localeCompare(right.name))
      .slice(offset - 1, offset - 1 + limit)
      .map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name));
    return entries.length > 0 ? entries.join("\n") : "(empty directory)";
  }
  if (!info.isFile()) {
    throw new Error(`Not a regular file: ${requested}`);
  }
  const handle = await open(target, "r");
  try {
    const length = Math.min(info.size, READ_MAX_BYTES * 4);
    const buffer = Buffer.alloc(length);
    const read = await handle.read(buffer, 0, length, 0);
    const bytes = buffer.subarray(0, read.bytesRead);
    if (bytes.subarray(0, 8_000).includes(0)) {
      return `[binary file: ${info.size} bytes]`;
    }
    const text = bytes.toString("utf8");
    const allLines = text.split("\n");
    // A trailing newline is not an extra empty line to display.
    if (allLines.length > 1 && allLines.at(-1) === "") allLines.pop();
    const page = allLines.slice(offset - 1, offset - 1 + limit);
    const numbered = page.map((line, index) => `${offset + index}: ${line}`);
    let output = numbered.join("\n");
    if (output.length > READ_MAX_BYTES) {
      output = output.slice(0, READ_MAX_BYTES);
    }
    const lastShown = offset + page.length - 1;
    if (lastShown < allLines.length || info.size > length || output.length >= READ_MAX_BYTES) {
      output += `\n[more content available; continue with offset=${lastShown + 1}]`;
    }
    return output;
  } finally {
    await handle.close();
  }
}

/**
 * Converts one glob pattern to an anchored regular expression. Supports `*`,
 * `**`, `?`, `{a,b}` and `[abc]`; everything else is literal.
 */
export function globToRegExp(pattern: string): RegExp {
  return new RegExp(`^${globSource(pattern)}$`, "u");
}

function globSource(pattern: string): string {
  let source = "";
  let index = 0;
  while (index < pattern.length) {
    const char = pattern.charAt(index);
    if (char === "*") {
      let stars = 0;
      while (pattern.charAt(index) === "*") {
        stars += 1;
        index += 1;
      }
      if (stars >= 2) {
        if (pattern.charAt(index) === "/") {
          source += "(?:[^/]+/)*";
          index += 1;
        } else {
          source += ".*";
        }
      } else {
        source += "[^/]*";
      }
      continue;
    }
    if (char === "?") {
      source += "[^/]";
      index += 1;
      continue;
    }
    if (char === "{") {
      const close = pattern.indexOf("}", index);
      if (close === -1) {
        source += escapeRegExp(char);
        index += 1;
        continue;
      }
      const alternatives = pattern
        .slice(index + 1, close)
        .split(",")
        .map((alternative) => globSource(alternative));
      source += `(?:${alternatives.join("|")})`;
      index = close + 1;
      continue;
    }
    if (char === "[") {
      const close = pattern.indexOf("]", index);
      if (close === -1) {
        source += escapeRegExp(char);
        index += 1;
        continue;
      }
      const body = pattern.slice(index + 1, close);
      source += `[${body.startsWith("!") ? `^${body.slice(1)}` : body}]`;
      index = close + 1;
      continue;
    }
    source += escapeRegExp(char);
    index += 1;
  }
  return source;
}

/** Depth-first walk of the workspace, skipping ignored and (by default) hidden entries. */
async function* walkWorkspaceFiles(
  absolute: string,
  relative: string,
  hidden: boolean,
): AsyncGenerator<string> {
  const entries = await readdir(absolute, { withFileTypes: true }).catch(() => []);
  for (const entry of entries.toSorted((left, right) => left.name.localeCompare(right.name))) {
    if (!hidden && entry.name.startsWith(".")) continue;
    const childRelative = relative ? `${relative}/${entry.name}` : entry.name;
    const childAbsolute = path.join(absolute, entry.name);
    if (entry.isDirectory()) {
      if (WALK_IGNORED_DIRECTORIES.has(entry.name)) continue;
      yield* walkWorkspaceFiles(childAbsolute, childRelative, hidden);
      continue;
    }
    if (entry.isFile()) {
      yield childRelative;
    }
  }
}

async function globTool(
  host: CustomEndpointToolHost,
  args: Readonly<Record<string, unknown>>,
): Promise<string> {
  const pattern = stringArg(args, "pattern");
  const searchPath = optionalStringArg(args, "path");
  const hidden = optionalBooleanArg(args, "hidden");
  const limit = boundedInteger(
    optionalNumberArg(args, "limit"),
    SEARCH_DEFAULT_LIMIT,
    1,
    SEARCH_MAX_LIMIT,
  );
  const root = await resolveWorkspacePath(host.cwd, searchPath ?? ".");
  const rootInfo = await stat(root);
  if (!rootInfo.isDirectory()) {
    throw new Error(`Search path is not a directory: ${searchPath ?? "."}`);
  }
  const matcher = globToRegExp(pattern);
  const matches: string[] = [];
  let truncated = false;
  for await (const relative of walkWorkspaceFiles(root, "", hidden)) {
    if (!matcher.test(relative)) continue;
    if (matches.length >= limit) {
      truncated = true;
      break;
    }
    matches.push(relative);
  }
  if (matches.length === 0) return "No files found";
  return [
    ...matches,
    ...(truncated
      ? [
          "",
          `(Results are truncated: showing first ${matches.length} files. Use a more specific pattern or path.)`,
        ]
      : []),
  ].join("\n");
}

async function grepTool(
  host: CustomEndpointToolHost,
  args: Readonly<Record<string, unknown>>,
): Promise<string> {
  const pattern = stringArg(args, "pattern");
  const searchPath = optionalStringArg(args, "path");
  const include = optionalStringArg(args, "include");
  const literal = optionalBooleanArg(args, "literal");
  const caseSensitive =
    args.caseSensitive === undefined ? true : optionalBooleanArg(args, "caseSensitive");
  const limit = boundedInteger(
    optionalNumberArg(args, "limit"),
    SEARCH_DEFAULT_LIMIT,
    1,
    SEARCH_MAX_LIMIT,
  );

  let matcher: RegExp;
  try {
    matcher = new RegExp(literal ? escapeRegExp(pattern) : pattern, caseSensitive ? "u" : "iu");
  } catch (cause) {
    throw new Error(`Invalid regular expression: ${errorMessage(cause)}`, { cause });
  }

  const root = await resolveWorkspacePath(host.cwd, searchPath ?? ".");
  const rootInfo = await stat(root);
  const includeMatcher = include === undefined ? undefined : globToRegExp(include);
  const files: string[] = [];
  if (rootInfo.isFile()) {
    files.push(root);
  } else if (rootInfo.isDirectory()) {
    for await (const relative of walkWorkspaceFiles(root, "", false)) {
      if (includeMatcher !== undefined) {
        const base = relative.split("/").pop() ?? relative;
        if (!includeMatcher.test(relative) && !includeMatcher.test(base)) continue;
      }
      files.push(path.join(root, relative));
    }
  } else {
    throw new Error(`Search path is neither a file nor a directory: ${searchPath ?? "."}`);
  }

  const matches: string[] = [];
  let truncated = false;
  for (const file of files) {
    if (matches.length >= limit) {
      truncated = true;
      break;
    }
    const content = await readTextFile(file, GREP_MAX_FILE_BYTES);
    if (content === null) continue;
    const display = toPosixRelative(rootInfo.isFile() ? path.dirname(root) : root, file);
    const lines = content.split("\n");
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index] ?? "";
      if (!matcher.test(line)) continue;
      if (matches.length >= limit) {
        truncated = true;
        break;
      }
      const preview =
        line.length > GREP_MAX_LINE_CHARS ? `${line.slice(0, GREP_MAX_LINE_CHARS)}…` : line;
      matches.push(`${display}:${index + 1}: ${preview.trimEnd()}`);
    }
  }

  if (matches.length === 0) return "No matches found";
  return [
    ...matches,
    ...(truncated
      ? [
          "",
          `(Results are truncated: showing first ${matches.length} matches. Use a more specific path or pattern.)`,
        ]
      : []),
  ].join("\n");
}

interface PatchHunkLine {
  readonly prefix: " " | "-" | "+";
  readonly text: string;
}

interface PatchHunk {
  readonly lines: ReadonlyArray<PatchHunkLine>;
  readonly endOfFile: boolean;
}

interface PatchOperation {
  readonly kind: "add" | "update" | "delete";
  readonly path: string;
  readonly moveTo?: string;
  readonly hunks: ReadonlyArray<PatchHunk>;
  readonly addedLines: ReadonlyArray<string>;
}

/** Parses the `*** Begin Patch` grammar shared by the Codex and OpenCode patch tools. */
function parsePatch(patchText: string): ReadonlyArray<PatchOperation> {
  const lines = patchText.replaceAll("\r\n", "\n").split("\n");
  let index = 0;
  while (index < lines.length && (lines[index] ?? "").trim() !== "*** Begin Patch") index += 1;
  if (index === lines.length) {
    throw new Error('Patch must start with "*** Begin Patch".');
  }
  index += 1;
  const operations: PatchOperation[] = [];

  while (index < lines.length) {
    const line = lines[index] ?? "";
    if (line.trim() === "*** End Patch") {
      return operations;
    }
    if (line.startsWith("*** Add File: ")) {
      const filePath = line.slice("*** Add File: ".length).trim();
      index += 1;
      const added: string[] = [];
      while (index < lines.length && !(lines[index] ?? "").startsWith("*** ")) {
        const contentLine = lines[index] ?? "";
        if (contentLine === "") {
          added.push("");
        } else if (contentLine.startsWith("+")) {
          added.push(contentLine.slice(1));
        } else {
          throw new Error(`Add File lines must start with "+": ${contentLine}`);
        }
        index += 1;
      }
      operations.push({ kind: "add", path: filePath, hunks: [], addedLines: added });
      continue;
    }
    if (line.startsWith("*** Delete File: ")) {
      operations.push({
        kind: "delete",
        path: line.slice("*** Delete File: ".length).trim(),
        hunks: [],
        addedLines: [],
      });
      index += 1;
      continue;
    }
    if (line.startsWith("*** Update File: ")) {
      const filePath = line.slice("*** Update File: ".length).trim();
      index += 1;
      let moveTo: string | undefined;
      if ((lines[index] ?? "").startsWith("*** Move to: ")) {
        moveTo = (lines[index] ?? "").slice("*** Move to: ".length).trim();
        index += 1;
      }
      const hunks: PatchHunk[] = [];
      let current: PatchHunkLine[] = [];
      let endOfFile = false;
      const flush = (): void => {
        if (current.length > 0 || endOfFile) {
          hunks.push({ lines: [...current], endOfFile });
          current = [];
          endOfFile = false;
        }
      };
      while (index < lines.length) {
        const hunkLine = lines[index] ?? "";
        if (hunkLine === "*** End of File") {
          endOfFile = true;
          index += 1;
          continue;
        }
        if (hunkLine.startsWith("*** Move to: ")) {
          // The grammar puts Move to before the hunks; accept it anywhere in
          // the block so a model that appends it after a hunk still works.
          moveTo = hunkLine.slice("*** Move to: ".length).trim();
          index += 1;
          continue;
        }
        if (hunkLine.startsWith("*** ")) break;
        if (hunkLine.startsWith("@@")) {
          flush();
          index += 1;
          continue;
        }
        const prefix = hunkLine.charAt(0);
        if (prefix === " " || prefix === "-" || prefix === "+") {
          current.push({ prefix, text: hunkLine.slice(1) });
          index += 1;
          continue;
        }
        if (hunkLine === "") {
          current.push({ prefix: " ", text: "" });
          index += 1;
          continue;
        }
        throw new Error(`Unexpected patch line: ${hunkLine}`);
      }
      flush();
      operations.push({
        kind: "update",
        path: filePath,
        ...(moveTo === undefined ? {} : { moveTo }),
        hunks,
        addedLines: [],
      });
      continue;
    }
    throw new Error(`Unexpected patch header: ${line}`);
  }
  throw new Error('Patch is missing "*** End Patch".');
}

function findLineSequence(
  lines: ReadonlyArray<string>,
  needle: ReadonlyArray<string>,
  from: number,
): number {
  for (let start = from; start <= lines.length - needle.length; start += 1) {
    let matches = true;
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (lines[start + offset] !== needle[offset]) {
        matches = false;
        break;
      }
    }
    if (matches) return start;
  }
  return -1;
}

function applyPatchHunks(
  fileLines: ReadonlyArray<string>,
  hunks: ReadonlyArray<PatchHunk>,
): string[] {
  let lines = [...fileLines];
  let cursor = 0;
  for (const hunk of hunks) {
    const oldLines = hunk.lines.filter((line) => line.prefix !== "+").map((line) => line.text);
    const newLines = hunk.lines.filter((line) => line.prefix !== "-").map((line) => line.text);
    if (oldLines.length === 0) {
      throw new Error("A hunk needs context or removed lines to locate it.");
    }
    const found = findLineSequence(lines, oldLines, cursor);
    if (found < 0) {
      throw new Error(`Hunk not found near line ${cursor + 1}: "${(oldLines[0] ?? "").trim()}"`);
    }
    if (hunk.endOfFile && found + oldLines.length !== lines.length) {
      throw new Error("Hunk marked *** End of File but does not reach the end of the file.");
    }
    lines = [...lines.slice(0, found), ...newLines, ...lines.slice(found + oldLines.length)];
    cursor = found + newLines.length;
  }
  return lines;
}

async function applyPatchTool(
  host: CustomEndpointToolHost,
  args: Readonly<Record<string, unknown>>,
): Promise<string> {
  const operations = parsePatch(stringArg(args, "patchText"));
  if (operations.length === 0) throw new Error("Patch contains no file operations.");
  const applied: string[] = [];
  for (const operation of operations) {
    const target = await resolveWorkspacePath(host.cwd, operation.path);
    if (operation.kind === "add") {
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, `${operation.addedLines.join("\n")}\n`, "utf8");
      applied.push(`A ${operation.path}`);
      continue;
    }
    if (operation.kind === "delete") {
      await unlink(target);
      applied.push(`D ${operation.path}`);
      continue;
    }
    const content = await readTextFile(target, EDIT_MAX_FILE_BYTES);
    if (content === null)
      throw new Error(`Cannot patch an oversized or binary file: ${operation.path}`);
    const endsWithNewline = content.endsWith("\n");
    const fileLines = content.split("\n");
    if (endsWithNewline) fileLines.pop();
    const updated = applyPatchHunks(fileLines, operation.hunks);
    await writeFile(target, updated.join("\n") + (endsWithNewline ? "\n" : ""), "utf8");
    if (operation.moveTo !== undefined) {
      const moveTarget = await resolveWorkspacePath(host.cwd, operation.moveTo);
      await mkdir(path.dirname(moveTarget), { recursive: true });
      await rename(target, moveTarget);
      applied.push(`M ${operation.path} -> ${operation.moveTo}`);
    } else {
      applied.push(`M ${operation.path}`);
    }
  }
  return applied.join("\n");
}

async function writeTool(
  host: CustomEndpointToolHost,
  args: Readonly<Record<string, unknown>>,
): Promise<string> {
  const requested = stringArg(args, "path");
  const content = args.content;
  if (typeof content !== "string") throw new Error("content must be a string.");
  const target = await resolveWorkspacePath(host.cwd, requested);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content, "utf8");
  return `Wrote ${Buffer.byteLength(content)} bytes to ${path.relative(host.cwd, target) || requested}.`;
}

async function readUtf8File(target: string): Promise<string> {
  const handle = await open(target, "r");
  try {
    const info = await handle.stat();
    if (info.size > EDIT_MAX_FILE_BYTES) {
      throw new Error(`File is too large to edit (limit ${EDIT_MAX_FILE_BYTES} bytes).`);
    }
    const buffer = Buffer.alloc(info.size);
    const read = await handle.read(buffer, 0, info.size, 0);
    return buffer.subarray(0, read.bytesRead).toString("utf8");
  } finally {
    await handle.close();
  }
}

async function editTool(
  host: CustomEndpointToolHost,
  args: Readonly<Record<string, unknown>>,
): Promise<string> {
  const requested = stringArg(args, "path");
  const oldString = stringArg(args, "oldString");
  const newString = args.newString;
  if (typeof newString !== "string") throw new Error("newString must be a string.");
  if (oldString === newString) throw new Error("newString must differ from oldString.");
  const replaceAll = optionalBooleanArg(args, "replaceAll");
  const target = await resolveWorkspacePath(host.cwd, requested);
  const content = await readUtf8File(target);
  const occurrences = content.split(oldString).length - 1;
  if (occurrences === 0) {
    throw new Error(`oldString was not found in ${requested}.`);
  }
  if (occurrences > 1 && !replaceAll) {
    throw new Error(
      `oldString matches ${occurrences} times in ${requested}; add surrounding context or set replaceAll.`,
    );
  }
  const next = replaceAll
    ? content.split(oldString).join(newString)
    : content.replace(oldString, newString);
  await writeFile(target, next, "utf8");
  return `Replaced ${replaceAll ? occurrences : 1} occurrence(s) in ${requested}.`;
}

async function persistFullOutput(text: string): Promise<string> {
  const directory = path.join(os.tmpdir(), "fhra-endpoint-tool-output");
  await mkdir(directory, { recursive: true });
  const file = path.join(
    directory,
    `${Date.now()}-${process.pid}-${Math.random().toString(36).slice(2)}.txt`,
  );
  await writeFile(file, text, "utf8");
  return file;
}

async function bashTool(
  host: CustomEndpointToolHost,
  args: Readonly<Record<string, unknown>>,
  signal: AbortSignal | undefined,
): Promise<string> {
  const command = stringArg(args, "command");
  const workdir = optionalStringArg(args, "workdir");
  const requestedTimeout = optionalNumberArg(args, "timeout") ?? BASH_DEFAULT_TIMEOUT_MS;
  const timeoutMs = Math.min(BASH_MAX_TIMEOUT_MS, Math.max(1_000, Math.trunc(requestedTimeout)));
  const cwd = workdir === undefined ? host.cwd : path.resolve(host.cwd, workdir);
  const info = await stat(cwd).catch(() => null);
  if (info?.isDirectory() !== true) {
    throw new Error(`Working directory does not exist: ${cwd}`);
  }
  const windows = process.platform === "win32";
  const shell = windows
    ? (process.env.ComSpec ?? "cmd.exe")
    : (resolveLoginShell(process.platform, process.env.SHELL) ?? "/bin/sh");
  const shellArgs = windows ? ["/d", "/s", "/c", command] : ["-lc", command];
  if (optionalBooleanArg(args, "background")) {
    return await startBackgroundShell(host, { command, cwd, shell, shellArgs });
  }
  const result = await runProcess(shell, shellArgs, {
    cwd,
    timeoutMs,
    ...(signal === undefined ? {} : { signal }),
    allowNonZeroExit: true,
    outputMode: "truncate",
    maxBufferBytes: BASH_MAX_OUTPUT_BYTES,
  });
  const status = [
    `exit code: ${result.code ?? "null"}`,
    ...(result.signal === null ? [] : [`signal: ${result.signal}`]),
    ...(result.timedOut ? ["timed out"] : []),
  ].join(", ");
  const sections = [status];
  if (result.stdout.length > 0) sections.push(result.stdout.trimEnd());
  if (result.stderr.length > 0) sections.push(`stderr:\n${result.stderr.trimEnd()}`);
  if (result.stdoutTruncated === true || result.stderrTruncated === true) {
    sections.push("[output truncated at the process buffer limit]");
  }
  const output = sections.join("\n");
  if (output.length <= TOOL_RESULT_MAX_CHARS) return output;
  const fullPath = await persistFullOutput(output);
  return `${output.slice(0, TOOL_RESULT_MAX_CHARS)}\n[output truncated; full result: ${fullPath}]`;
}

/** Spawns a background command and registers it under the session. */
async function startBackgroundShell(
  host: CustomEndpointToolHost,
  input: {
    readonly command: string;
    readonly cwd: string;
    readonly shell: string;
    readonly shellArgs: ReadonlyArray<string>;
  },
): Promise<string> {
  const registry = host.shells;
  if (registry === undefined) {
    throw new Error("Background commands are not available in this session.");
  }
  const child = spawnProcess(input.shell, input.shellArgs, {
    cwd: input.cwd,
    stdio: "pipe",
    ownProcessGroup: true,
  });
  const shell: BackgroundShell = {
    id: crypto.randomUUID(),
    child,
    output: "",
    outputTruncated: false,
    readOffset: 0,
    exitCode: null,
    signal: null,
    running: true,
  };
  const append = (chunk: Buffer | string): void => {
    if (shell.output.length >= BACKGROUND_OUTPUT_MAX_CHARS) {
      shell.outputTruncated = true;
      return;
    }
    shell.output += typeof chunk === "string" ? chunk : chunk.toString("utf8");
  };
  child.stdout.on("data", append);
  child.stderr.on("data", append);
  // A command may exit between a check and a write; EPIPE is not a session error.
  child.stdin.on("error", () => undefined);
  child.on("exit", (code, signal) => {
    shell.exitCode = code;
    shell.signal = signal;
    shell.running = false;
  });
  child.on("error", (error) => {
    append(`\n[spawn error] ${error.message}\n`);
    shell.running = false;
  });
  registry.add(shell);
  return [
    `Started background command ${shell.id} (pid ${child.pid ?? "unknown"}).`,
    `Use bash_output with shellId ${shell.id} to read output, write input, wait, or stop it.`,
  ].join("\n");
}

function waitForBackgroundShell(shell: BackgroundShell, waitMs: number): Promise<void> {
  const deadline = Date.now() + waitMs;
  return new Promise((resolve) => {
    const poll = (): void => {
      if (!shell.running || Date.now() >= deadline) {
        resolve();
        return;
      }
      setTimeout(poll, 25);
    };
    poll();
  });
}

async function bashOutputTool(
  host: CustomEndpointToolHost,
  args: Readonly<Record<string, unknown>>,
): Promise<string> {
  const shellId = stringArg(args, "shellId");
  const shell = host.shells?.get(shellId);
  if (shell === undefined) {
    throw new Error(`Unknown background command: ${shellId}`);
  }
  const input = optionalStringArg(args, "input");
  if (input !== undefined) {
    if (!shell.running) throw new Error(`Background command ${shellId} already exited.`);
    shell.child.stdin.write(input);
  }
  if (optionalBooleanArg(args, "stop") && shell.running) {
    signalOwnedChildProcess(shell.child, "SIGTERM");
    const escalation = setTimeout(() => {
      if (shell.running) signalOwnedChildProcess(shell.child, "SIGKILL");
    }, 1_000);
    (escalation as { unref?: () => void }).unref?.();
  }
  const waitMs = boundedInteger(
    optionalNumberArg(args, "waitMs"),
    BACKGROUND_DEFAULT_WAIT_MS,
    0,
    BACKGROUND_MAX_WAIT_MS,
  );
  if (waitMs > 0) await waitForBackgroundShell(shell, waitMs);
  const fresh = shell.output.slice(shell.readOffset);
  shell.readOffset = shell.output.length;
  const status = shell.running
    ? `running (pid ${shell.child.pid ?? "unknown"})`
    : `exited (code ${shell.exitCode ?? "null"}${shell.signal === null ? "" : `, signal ${shell.signal}`})`;
  return [
    `status: ${status}`,
    fresh.length > 0 ? fresh.trimEnd() : "(no new output)",
    ...(shell.outputTruncated ? ["[output truncated at the buffer limit]"] : []),
  ].join("\n");
}

function isPrivateAddress(address: string): boolean {
  const normalized = address.toLowerCase();
  if (normalized === "::1" || normalized === "::") return true;
  if (
    normalized.startsWith("fe80:") ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd")
  ) {
    return true;
  }
  const mapped = normalized.startsWith("::ffff:") ? normalized.slice("::ffff:".length) : normalized;
  const octets = mapped.split(".");
  if (octets.length !== 4) return false;
  const first = Number(octets[0]);
  const second = Number(octets[1]);
  if (!Number.isInteger(first) || !Number.isInteger(second)) return false;
  if (first === 0 || first === 10 || first === 127) return true;
  if (first === 172 && second >= 16 && second <= 31) return true;
  if (first === 192 && second === 168) return true;
  if (first === 169 && second === 254) return true;
  return false;
}

export interface WebFetchDependencies {
  readonly fetch?: (input: string | URL | Request, init?: RequestInit) => Promise<Response>;
  /** Resolves a hostname to its addresses; tests replace it to stay offline. */
  readonly lookup?: (hostname: string) => Promise<ReadonlyArray<string>>;
}

async function assertFetchableUrl(
  raw: string,
  resolveHost: (hostname: string) => Promise<ReadonlyArray<string>>,
): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`Invalid URL: ${raw}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("URL must use http:// or https://");
  }
  if (url.username || url.password) {
    throw new Error("URL must not include credentials");
  }
  const addresses = await resolveHost(url.hostname);
  if (addresses.some((address) => isPrivateAddress(address))) {
    throw new Error(`Refusing to fetch a private or loopback address: ${url.hostname}`);
  }
  return url;
}

async function readResponseBody(
  response: Response,
  maxBytes: number,
): Promise<{ readonly text: string; readonly truncated: boolean }> {
  if (!response.body) return { text: "", truncated: false };
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  let truncated = false;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    const remaining = maxBytes - total;
    if (value.byteLength > remaining) {
      chunks.push(value.subarray(0, remaining));
      total = maxBytes;
      truncated = true;
      await reader.cancel().catch(() => undefined);
      break;
    }
    chunks.push(value);
    total += value.byteLength;
  }
  return { text: Buffer.concat(chunks).toString("utf8"), truncated };
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/giu, (_match, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/gu, (_match, decimal: string) =>
      String.fromCodePoint(Number.parseInt(decimal, 10)),
    )
    .replace(/&nbsp;/gu, " ")
    .replace(/&quot;/gu, '"')
    .replace(/&#39;|&apos;/gu, "'")
    .replace(/&lt;/gu, "<")
    .replace(/&gt;/gu, ">")
    .replace(/&amp;/gu, "&");
}

function stripHtmlTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]+>/gu, "")).replace(/[ \t]+\n/gu, "\n");
}

/** Small HTML-to-Markdown projection: headings, links, lists, code and paragraphs. */
function htmlToMarkdown(html: string): string {
  const withoutEmbedded = html.replace(
    /<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/giu,
    "",
  );
  const converted = withoutEmbedded
    .replace(
      /<pre\b[^>]*>([\s\S]*?)<\/pre>/giu,
      (_match, inner: string) => `\n\`\`\`\n${stripHtmlTags(inner).trimEnd()}\n\`\`\`\n`,
    )
    .replace(
      /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/giu,
      (_match, level: string, inner: string) =>
        `\n${"#".repeat(Number(level))} ${stripHtmlTags(inner).trim()}\n`,
    )
    .replace(
      /<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/giu,
      (_match, href: string, inner: string) => `[${stripHtmlTags(inner).trim()}](${href})`,
    )
    .replace(/<li\b[^>]*>/giu, "\n- ")
    .replace(/<(?:br|hr)\s*\/?>/giu, "\n")
    .replace(/<\/(?:p|div|li|ul|ol|tr|table|section|article|header|footer)>/giu, "\n")
    .replace(/<[^>]+>/gu, "");
  return decodeEntities(converted)
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}

/**
 * Fetches one URL for the webfetch tool. Redirects are followed manually so
 * every hop is re-checked against the private-address refusal.
 */
export async function webfetchUrl(
  rawUrl: string,
  options: {
    readonly format?: "markdown" | "text" | "html";
    readonly timeoutMs?: number;
  } = {},
  dependencies: WebFetchDependencies = {},
): Promise<string> {
  const fetchImpl = dependencies.fetch ?? globalThis.fetch;
  const resolveHost =
    dependencies.lookup ??
    (async (hostname: string) =>
      (await lookup(hostname, { all: true })).map((entry) => entry.address));
  const format = options.format ?? "markdown";
  const timeoutMs = Math.min(
    WEBFETCH_MAX_TIMEOUT_SECONDS * 1_000,
    Math.max(1_000, options.timeoutMs ?? WEBFETCH_DEFAULT_TIMEOUT_SECONDS * 1_000),
  );

  let url = await assertFetchableUrl(rawUrl, resolveHost);
  let response: Response | undefined;
  for (let hop = 0; hop <= WEBFETCH_MAX_REDIRECTS; hop += 1) {
    response = await fetchImpl(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; Fhra/1.0)",
        Accept: "text/markdown, text/html, text/plain, application/json;q=0.8, */*;q=0.1",
      },
    });
    if (![301, 302, 303, 307, 308].includes(response.status)) break;
    const location = response.headers.get("location");
    if (!location) break;
    url = await assertFetchableUrl(new URL(location, url).toString(), resolveHost);
  }
  if (!response) throw new Error("The request did not start.");
  if (!response.ok) {
    throw new Error(`Request failed with HTTP ${response.status} ${response.statusText}`.trim());
  }
  const { text, truncated } = await readResponseBody(response, WEBFETCH_MAX_BYTES);
  const contentType = response.headers.get("content-type") ?? "";
  const isHtml = contentType.includes("html") || /^\s*<(!doctype|html)/iu.test(text);
  const body =
    isHtml && format === "markdown"
      ? htmlToMarkdown(text)
      : isHtml && format === "text"
        ? stripHtmlTags(text)
        : text;
  const note = truncated ? `\n[response truncated at ${WEBFETCH_MAX_BYTES} bytes]` : "";
  return `${body}${note}`;
}

async function webfetchTool(
  host: CustomEndpointToolHost,
  args: Readonly<Record<string, unknown>>,
): Promise<string> {
  const url = stringArg(args, "url");
  const formatArg = optionalStringArg(args, "format");
  const format =
    formatArg === "text" || formatArg === "html" || formatArg === "markdown"
      ? formatArg
      : "markdown";
  const timeoutSeconds = boundedInteger(
    optionalNumberArg(args, "timeout"),
    WEBFETCH_DEFAULT_TIMEOUT_SECONDS,
    1,
    WEBFETCH_MAX_TIMEOUT_SECONDS,
  );
  return await webfetchUrl(url, { format, timeoutMs: timeoutSeconds * 1_000 });
}

/**
 * Runs one call and always resolves to the text the model reads back: a
 * failure is a tool result, never an exception inside the turn loop.
 */
export async function executeCustomEndpointTool(
  host: CustomEndpointToolHost,
  call: CustomEndpointToolCall,
): Promise<string> {
  if (!host.cwd) return "Error: this session has no workspace.";
  try {
    if (endpointToolApproval(host, call.name) === "ask" && call.approved !== true) {
      throw new Error(`${call.name} requires approval in this session.`);
    }
    switch (call.name) {
      case "read":
        return await readTool(host, call.args);
      case "grep":
        return await grepTool(host, call.args);
      case "glob":
        return await globTool(host, call.args);
      case "write":
        if (!workspaceWritesAllowed(host)) throw new Error("write is not allowed in this session.");
        return await writeTool(host, call.args);
      case "edit":
        if (!workspaceWritesAllowed(host)) throw new Error("edit is not allowed in this session.");
        return await editTool(host, call.args);
      case "apply_patch":
        if (!workspaceWritesAllowed(host)) {
          throw new Error("apply_patch is not allowed in this session.");
        }
        return await applyPatchTool(host, call.args);
      case "bash":
        if (!shellAllowed(host)) throw new Error("bash is not allowed in this session.");
        return await bashTool(host, call.args, call.signal);
      case "bash_output":
        if (!shellAllowed(host)) throw new Error("bash_output is not allowed in this session.");
        return await bashOutputTool(host, call.args);
      case "webfetch":
        return await webfetchTool(host, call.args);
      default:
        return `Error: unknown tool ${call.name}.`;
    }
  } catch (cause) {
    return `Error: ${errorMessage(cause)}`;
  }
}
