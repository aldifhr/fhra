// FILE: skillInstall.ts
// Purpose: Install portable skills from a public GitHub repository. Validates the source
//          (no traversal, github.com only), fetches the skill's SKILL.md with a byte cap,
//          derives the catalog name from frontmatter, and records provenance next to it.
// Layer: Server provider helper
// Exports: parseSkillSource, buildSkillPreview, selectSkillPath, previewSkillInstall, installSkill

import * as fs from "node:fs/promises";
import * as nodePath from "node:path";

import type { ProviderSkillInstallPreview, ProviderSkillInstallResult } from "@fhra/contracts";

import { ensureFhraSkillsDir, fhraSkillsDir, parseSkillFrontmatter } from "./skillsCatalog.ts";

const MAX_SOURCE_LENGTH = 2048;
const MAX_SKILL_BYTES = 256 * 1024;
const MAX_TREE_BYTES = 16 * 1024 * 1024;
const MAX_PATH_SEGMENTS = 8;
const MAX_REF_LENGTH = 200;
const FETCH_TIMEOUT_MS = 15_000;
const SKILL_NAME_MAX_LENGTH = 64;
const OWNER_REPO_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const PATH_SEGMENT_PATTERN = /^[A-Za-z0-9._-]+$/;
const SKILL_NAME_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;
const REF_PATTERN = /^[A-Za-z0-9._/-]+$/;
const GITHUB_PREFIX_PATTERN = /^(?:https?:\/\/)?(?:www\.)?github\.com\//i;
// skills.sh is the discovery directory; its pages map 1:1 to `owner/repo/skill` ids that the
// installer resolves against GitHub, so a copied directory link is a valid source.
const SKILLS_SH_PREFIX_PATTERN = /^(?:https?:\/\/)?(?:www\.)?skills\.sh\//i;
const SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*:\/\//i;

export interface ParsedSkillSource {
  readonly owner: string;
  readonly repo: string;
  /** Skill folder inside the repository; empty when the repository root is the skill. */
  readonly path: string;
  readonly ref: string | undefined;
}

/** Normalizes `owner/repo[/path]` and github.com URLs, rejecting anything uninstallable. */
export function parseSkillSource(raw: string, refOverride?: string): ParsedSkillSource {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Enter a GitHub repository or skill URL.");
  }
  if (trimmed.length > MAX_SOURCE_LENGTH) {
    throw new Error("That source is too long.");
  }

  let remainder: string;
  let githubUrl = false;
  if (GITHUB_PREFIX_PATTERN.test(trimmed)) {
    remainder = trimmed.replace(GITHUB_PREFIX_PATTERN, "");
    githubUrl = true;
  } else if (SKILLS_SH_PREFIX_PATTERN.test(trimmed)) {
    // `https://skills.sh/owner/repo/skill` mirrors the `owner/repo/skill` id.
    remainder = trimmed.replace(SKILLS_SH_PREFIX_PATTERN, "");
  } else if (SCHEME_PATTERN.test(trimmed)) {
    throw new Error("Only public github.com or skills.sh links can be installed.");
  } else {
    remainder = trimmed;
  }

  // Drop query strings and fragments, and tolerate a trailing `.git` clone suffix.
  remainder = remainder.split(/[?#]/, 1)[0] ?? "";
  const segments = remainder.split("/").filter((segment) => segment.length > 0);
  if (segments.length < 2) {
    throw new Error("Use `owner/repo` or a link to the skill on github.com or skills.sh.");
  }

  const [owner, repoWithSuffix, ...rest] = segments;
  if (!owner || !repoWithSuffix) {
    throw new Error("Use `owner/repo` or a link to the skill on github.com or skills.sh.");
  }
  const repo = repoWithSuffix.replace(/\.git$/i, "");
  if (!OWNER_REPO_PATTERN.test(owner) || !OWNER_REPO_PATTERN.test(repo)) {
    throw new Error(`"${owner}/${repo}" is not a valid GitHub repository.`);
  }

  let pathSegments = rest;
  let treeRef = refOverride?.trim() || undefined;
  if (githubUrl && (pathSegments[0] === "tree" || pathSegments[0] === "blob")) {
    const [, maybeRef, ...afterRef] = pathSegments;
    pathSegments = afterRef;
    if (!treeRef && maybeRef) {
      // GitHub tree URLs resolve multi-segment refs server-side; a single segment is the
      // common case and an explicit ref covers branch names that contain slashes.
      treeRef = maybeRef;
    }
  }

  const ref = validateRef(treeRef);
  const normalizedSegments = pathSegments.map(validatePathSegment);
  const last = normalizedSegments.at(-1);
  if (last && last.toLowerCase() === "skill.md") {
    normalizedSegments.pop();
  }
  if (normalizedSegments.length > MAX_PATH_SEGMENTS) {
    throw new Error("That skill folder is nested too deeply.");
  }

  return {
    owner,
    repo,
    path: normalizedSegments.join("/"),
    ref,
  };
}

function validateRef(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > MAX_REF_LENGTH || !REF_PATTERN.test(trimmed) || trimmed.includes("..")) {
    throw new Error("That Git ref is not supported.");
  }
  return trimmed;
}

function validatePathSegment(segment: string): string {
  if (!PATH_SEGMENT_PATTERN.test(segment) || segment === "." || segment === "..") {
    throw new Error("That skill path is not supported.");
  }
  return segment;
}

export interface SkillPreviewFields {
  readonly name: string;
  readonly description: string | undefined;
  readonly markdown: string;
}

/** Derives the catalog name and description from SKILL.md frontmatter and its folder. */
export function buildSkillPreview(
  markdown: string,
  parsed: Pick<ParsedSkillSource, "path" | "repo">,
): SkillPreviewFields {
  const frontmatter = parseSkillFrontmatter(markdown);
  const declaredName = typeof frontmatter.name === "string" ? frontmatter.name : undefined;
  const declaredDescription =
    typeof frontmatter.description === "string" ? frontmatter.description : undefined;
  const shortDescription =
    typeof frontmatter["short-description"] === "string"
      ? frontmatter["short-description"]
      : undefined;
  const folderName = parsed.path ? (parsed.path.split("/").at(-1) ?? parsed.repo) : parsed.repo;

  const name = normalizeSkillName(declaredName ?? folderName);
  const description = (declaredDescription ?? shortDescription)?.trim();
  return {
    name,
    description: description ? description : undefined,
    markdown,
  };
}

function normalizeSkillName(value: string): string {
  const name = value.trim().toLowerCase().replace(/\s+/g, "-");
  if (
    !name ||
    name.length > SKILL_NAME_MAX_LENGTH ||
    !SKILL_NAME_PATTERN.test(name) ||
    name.includes("..")
  ) {
    throw new Error(
      `The skill name "${value.trim()}" must be lowercase letters, numbers, dots, dashes, or underscores.`,
    );
  }
  return name;
}

function rawUrl(parsed: ParsedSkillSource, relativePath: string): string {
  // The ref is validated to path-safe characters; GitHub expects slashes in branch names raw.
  const ref = parsed.ref ?? "HEAD";
  const encodedPath = relativePath.split("/").map(encodeURIComponent).join("/");
  return `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${ref}/${encodedPath}`;
}

function directCandidatePaths(parsed: ParsedSkillSource): string[] {
  if (!parsed.path) {
    return ["SKILL.md"];
  }
  // Accept both a skill folder and a direct link to its SKILL.md.
  return [`${parsed.path}/SKILL.md`, parsed.path];
}

interface TreeEntryCache {
  readonly at: number;
  readonly paths: ReadonlyArray<string>;
  readonly truncated: boolean;
}

const TREE_CACHE_TTL_MS = 5 * 60_000;
const TREE_CACHE_LIMIT = 50;
const treeCache = new Map<string, TreeEntryCache>();

/** Lists SKILL.md paths through the GitHub tree API when a direct raw read missed. */
async function listSkillPaths(parsed: ParsedSkillSource): Promise<ReadonlyArray<string>> {
  const key = `${parsed.owner}/${parsed.repo}@${parsed.ref ?? "HEAD"}`;
  const cached = treeCache.get(key);
  if (cached && Date.now() - cached.at < TREE_CACHE_TTL_MS) {
    if (cached.truncated) {
      throw new Error("That repository is too large to search. Link to the skill folder instead.");
    }
    return cached.paths;
  }

  const ref = encodeURIComponent(parsed.ref ?? "HEAD");
  const response = await fetch(
    `https://api.github.com/repos/${parsed.owner}/${parsed.repo}/git/trees/${ref}?recursive=1`,
    {
      headers: {
        accept: "application/vnd.github+json",
        "user-agent": "fhra-skill-install",
      },
      redirect: "follow",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    },
  ).catch((error: unknown) => {
    throw new Error(`Could not reach GitHub: ${describeFetchError(error)}`);
  });

  if (response.status === 404) {
    throw new Error(`Repository ${parsed.owner}/${parsed.repo} was not found or is private.`);
  }
  if (response.status === 403 || response.status === 429) {
    throw new Error("GitHub rate limited this request. Try again in a few minutes.");
  }
  if (!response.ok) {
    throw new Error(`GitHub returned HTTP ${response.status}.`);
  }

  const bytes = await readBoundedBody(response, MAX_TREE_BYTES);
  if (bytes === undefined) {
    throw new Error("That repository listing is too large to search. Link to the skill folder.");
  }
  let payload: {
    readonly tree?: ReadonlyArray<{ readonly path?: unknown; readonly type?: unknown }>;
    readonly truncated?: unknown;
  };
  try {
    payload = JSON.parse(
      new TextDecoder("utf-8", { fatal: false }).decode(bytes),
    ) as typeof payload;
  } catch (error) {
    throw new Error("GitHub returned an unreadable repository listing.", { cause: error });
  }
  const paths = (payload.tree ?? [])
    .filter(
      (entry) =>
        entry.type === "blob" &&
        typeof entry.path === "string" &&
        (entry.path === "SKILL.md" || entry.path.endsWith("/SKILL.md")),
    )
    .map((entry) => entry.path as string);
  const truncated = payload.truncated === true;

  if (treeCache.size >= TREE_CACHE_LIMIT) {
    const oldest = treeCache.keys().next().value;
    if (oldest !== undefined) treeCache.delete(oldest);
  }
  treeCache.set(key, { at: Date.now(), paths, truncated });

  if (truncated) {
    throw new Error("That repository is too large to search. Link to the skill folder instead.");
  }
  return paths;
}

function skillFolder(path: string): string {
  return path.slice(0, -"/SKILL.md".length);
}

export function selectSkillPath(
  paths: ReadonlyArray<string>,
  requestedPath: string,
  repository: string,
): string {
  const matches = requestedPath
    ? paths.filter(
        (path) =>
          path === `${requestedPath}/SKILL.md` || path.endsWith(`/${requestedPath}/SKILL.md`),
      )
    : [...paths];

  // skills.sh names a skill independently of its folder (`vercel-react-native-skills` lives in
  // `skills/react-native-skills`), so fall back to the folder name when that suffix is unique.
  if (matches.length === 0 && requestedPath) {
    const byFolder = paths.filter((path) => {
      const folder = skillFolder(path).split("/").at(-1) ?? "";
      return folder.length > 0 && requestedPath.endsWith(folder);
    });
    if (byFolder.length === 1) return byFolder[0] as string;
    if (byFolder.length > 1) return pickSkillPath(byFolder, repository, requestedPath);
  }

  if (matches.length === 0) {
    throw new Error(
      `No SKILL.md found in ${repository}${requestedPath ? `/${requestedPath}` : ""}.`,
    );
  }
  if (matches.length > 1) return pickSkillPath(matches, repository, requestedPath);
  return matches[0] as string;
}

function pickSkillPath(
  matches: ReadonlyArray<string>,
  repository: string,
  requestedPath: string,
): never {
  const shown = matches.slice(0, 5).map(skillFolder).join(", ");
  throw new Error(
    `Found ${matches.length} skills matching ${repository}${requestedPath ? `/${requestedPath}` : ""}. Pick one: ${shown}${
      matches.length > 5 ? ", …" : ""
    }`,
  );
}

async function fetchMarkdown(url: string): Promise<string | undefined> {
  const response = await fetch(url, {
    headers: { "user-agent": "fhra-skill-install" },
    redirect: "follow",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  }).catch((error: unknown) => {
    throw new Error(`Could not reach GitHub: ${describeFetchError(error)}`);
  });

  if (response.status === 404) {
    return undefined;
  }
  if (response.status === 403 || response.status === 429) {
    throw new Error("GitHub rate limited this request. Try again in a few minutes.");
  }
  if (!response.ok) {
    throw new Error(`GitHub returned HTTP ${response.status}.`);
  }

  const bytes = await readBoundedBody(response, MAX_SKILL_BYTES);
  if (bytes === undefined) {
    throw new Error("That SKILL.md is too large to install.");
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}

/**
 * Reads a response body without trusting Content-Length: a repository can stream more than it
 * declares, and the installer must not buffer an unbounded payload.
 */
export async function readBoundedBody(
  response: Response,
  limit: number,
): Promise<Uint8Array | undefined> {
  const declaredLength = Number(response.headers.get("content-length") ?? "");
  if (Number.isFinite(declaredLength) && declaredLength > limit) {
    return undefined;
  }
  const body = response.body;
  if (!body) {
    return new Uint8Array();
  }
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      return undefined;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function describeFetchError(error: unknown): string {
  if (error instanceof Error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") {
      return "the request timed out.";
    }
    return error.message;
  }
  return String(error);
}

async function exists(target: string): Promise<boolean> {
  try {
    await fs.stat(target);
    return true;
  } catch {
    return false;
  }
}

/** Reads the skill without writing anything, so the UI can show it before install. */
export async function previewSkillInstall(input: {
  readonly baseDir: string;
  readonly source: string;
  readonly ref?: string | undefined;
}): Promise<ProviderSkillInstallPreview> {
  const parsed = parseSkillSource(input.source, input.ref);
  const repository = `${parsed.owner}/${parsed.repo}`;

  let markdown: string | undefined;
  let filePath = "";
  for (const candidate of directCandidatePaths(parsed)) {
    markdown = await fetchMarkdown(rawUrl(parsed, candidate));
    if (markdown !== undefined) {
      filePath = candidate.endsWith("SKILL.md") ? candidate : `${candidate}/SKILL.md`;
      break;
    }
  }

  // Skills directories differ per repository (`skills/<name>`, `<name>`, nested plugin
  // folders), so a skills.sh-style `owner/repo/<name>` id needs the tree lookup below.
  if (markdown === undefined) {
    filePath = selectSkillPath(await listSkillPaths(parsed), parsed.path, repository);
    markdown = await fetchMarkdown(rawUrl(parsed, filePath));
    if (markdown === undefined) {
      throw new Error(`Could not download ${filePath} from ${repository}.`);
    }
  }

  const skillPath = filePath === "SKILL.md" ? "" : filePath.slice(0, -"/SKILL.md".length);

  const preview = buildSkillPreview(markdown, { path: skillPath, repo: parsed.repo });
  const ref = parsed.ref ?? "HEAD";
  return {
    name: preview.name,
    ...(preview.description ? { description: preview.description } : {}),
    repository,
    skillPath: skillPath || ".",
    sourceUrl: `https://github.com/${repository}/blob/${ref}/${skillPath ? `${skillPath}/` : ""}SKILL.md`,
    markdown: preview.markdown,
    installed: await exists(nodePath.join(fhraSkillsDir(input.baseDir), preview.name)),
  };
}

/**
 * Writes the skill into `~/.fhra/skills/<name>`. Refuses to overwrite an existing skill so
 * a repo update cannot silently replace instructions the user already approved.
 */
export async function installSkill(input: {
  readonly baseDir: string;
  readonly source: string;
  readonly ref?: string | undefined;
}): Promise<ProviderSkillInstallResult> {
  const preview = await previewSkillInstall(input);
  return writeInstalledSkill({ baseDir: input.baseDir, preview });
}

/** Write step split out so installation can be tested without network access. */
export async function writeInstalledSkill(input: {
  readonly baseDir: string;
  readonly preview: ProviderSkillInstallPreview;
}): Promise<ProviderSkillInstallResult> {
  const preview = input.preview;
  const skillsDir = await ensureFhraSkillsDir(input.baseDir);
  if (
    !SKILL_NAME_PATTERN.test(preview.name) ||
    preview.name.includes("..") ||
    preview.name.includes("/") ||
    preview.name.includes("\\")
  ) {
    throw new Error(`"${preview.name}" is not a valid skill folder name.`);
  }
  const directory = nodePath.join(skillsDir, preview.name);

  try {
    await fs.mkdir(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(
        `A skill named "${preview.name}" is already installed. Remove it from ${skillsDir} to reinstall.`,
        { cause: error },
      );
    }
    throw error;
  }

  try {
    await fs.writeFile(nodePath.join(directory, "SKILL.md"), preview.markdown, {
      encoding: "utf-8",
      flag: "wx",
    });
    await fs.writeFile(
      nodePath.join(directory, ".fhra-skill.json"),
      `${JSON.stringify(
        {
          name: preview.name,
          repository: preview.repository,
          skillPath: preview.skillPath,
          sourceUrl: preview.sourceUrl,
          installedAt: new Date().toISOString(),
        },
        null,
        2,
      )}\n`,
      { encoding: "utf-8", flag: "wx" },
    );
  } catch (error) {
    await fs.rm(directory, { recursive: true, force: true }).catch(() => undefined);
    throw new Error(
      `Could not write the skill files: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }

  return { name: preview.name, directory };
}
