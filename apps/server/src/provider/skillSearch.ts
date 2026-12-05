// FILE: skillSearch.ts
// Purpose: Search the skills.sh directory from the server so the web app does not depend on a
//          cross-origin, undocumented endpoint. Results are only `owner/repo/skill` ids; the
//          installer still downloads SKILL.md from GitHub.
// Note: The documented `/api/v1/skills/search` endpoint requires a Vercel OIDC token, which a
//       local desktop app cannot mint, so this uses the older public `/api/search` response and
//       validates every result before offering it.
// Layer: Server provider helper
// Exports: normalizeSkillSearchQuery, mapSkillSearchPayload, searchSkillsSh

import type { ProviderSkillSearchResult, ProviderSkillSearchResultItem } from "@fhra/contracts";

import { readBoundedBody } from "./skillInstall.ts";

const SEARCH_ENDPOINT = "https://www.skills.sh/api/search";
const SEARCH_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 1024 * 1024;
const MAX_RESULTS = 20;
const MAX_QUERY_LENGTH = 80;
// GitHub owner names are alphanumeric and hyphens only; the dot check drops directory entries
// hosted on another site (`skills.volces.com/...`) that the installer cannot fetch from GitHub.
const GITHUB_OWNER_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const REPO_NAME_PATTERN = /^[A-Za-z0-9._-]+$/;

export function normalizeSkillSearchQuery(raw: string): string {
  const query = raw.trim().replace(/\s+/g, " ");
  if (query.length < 2) {
    throw new Error("Enter at least 2 characters to search skills.sh.");
  }
  return query.length > MAX_QUERY_LENGTH ? query.slice(0, MAX_QUERY_LENGTH) : query;
}

/** Reads the subset of the skills.sh payload the installer can act on. */
export function mapSkillSearchPayload(payload: unknown): ProviderSkillSearchResultItem[] {
  if (typeof payload !== "object" || payload === null) {
    return [];
  }
  const skills = (payload as { readonly skills?: unknown }).skills;
  if (!Array.isArray(skills)) {
    return [];
  }

  const results: ProviderSkillSearchResultItem[] = [];
  const seen = new Set<string>();
  for (const entry of skills) {
    if (typeof entry !== "object" || entry === null) continue;
    const record = entry as Record<string, unknown>;
    const id = typeof record.id === "string" ? record.id.trim() : "";
    const name = typeof record.name === "string" ? record.name.trim() : "";
    const source = typeof record.source === "string" ? record.source.trim() : "";
    if (!id || !name || !source || seen.has(id)) continue;
    const [owner, repo, ...rest] = source.split("/");
    if (
      !owner ||
      !repo ||
      rest.length > 0 ||
      !GITHUB_OWNER_PATTERN.test(owner) ||
      !REPO_NAME_PATTERN.test(repo) ||
      repo === "." ||
      repo === ".." ||
      (id !== source && !id.startsWith(`${source}/`))
    ) {
      continue;
    }
    seen.add(id);
    const installs =
      typeof record.installs === "number" && Number.isFinite(record.installs)
        ? record.installs
        : undefined;
    results.push({ id, name, source, ...(installs !== undefined ? { installs } : {}) });
    if (results.length >= MAX_RESULTS) break;
  }
  return results;
}

export async function searchSkillsSh(rawQuery: string): Promise<ProviderSkillSearchResult> {
  const query = normalizeSkillSearchQuery(rawQuery);
  const response = await fetch(`${SEARCH_ENDPOINT}?q=${encodeURIComponent(query)}`, {
    headers: { accept: "application/json", "user-agent": "fhra-skill-search" },
    redirect: "follow",
    signal: AbortSignal.timeout(SEARCH_TIMEOUT_MS),
  }).catch((error: unknown) => {
    const timedOut =
      error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new Error(
      timedOut
        ? "skills.sh took too long to respond."
        : `Could not reach skills.sh: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  });

  if (!response.ok) {
    throw new Error(`skills.sh returned HTTP ${response.status}.`);
  }

  const bytes = await readBoundedBody(response, MAX_RESPONSE_BYTES);
  if (bytes === undefined) {
    throw new Error("The skills.sh response was too large.");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder("utf-8", { fatal: false }).decode(bytes));
  } catch (error) {
    throw new Error("skills.sh returned an unreadable response.", { cause: error });
  }
  return { results: mapSkillSearchPayload(payload) };
}
