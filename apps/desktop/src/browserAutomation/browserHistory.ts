// FILE: browserAutomation/browserHistory.ts
// Purpose: Persist the bounded, local history of pages the agent visited so a
// later task can recover context without asking the user to repeat it.
// Layer: Desktop browser automation storage
// Depends on: Node filesystem only; no Electron or browser runtime imports.

import { appendFile, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const MAX_ENTRIES = 2_000;
const MAX_FILE_BYTES = 4 * 1024 * 1024;
const DUPLICATE_WINDOW_MS = 2 * 60_000;
const MAX_URL_BYTES = 8 * 1024;
const MAX_TITLE_BYTES = 2_048;

export interface BrowserHistoryVisit {
  readonly url: string;
  readonly title: string;
  readonly visitedAt: string;
  readonly threadId: string;
}

export interface BrowserHistoryResult {
  readonly entries: readonly BrowserHistoryVisit[];
  readonly truncated: boolean;
}

interface StoredEntry {
  url: string;
  title: string;
  visitedAt: string;
  threadId: string;
}

function truncateUtf8(value: string, maximumBytes: number): string {
  const bytes = Buffer.from(value, "utf8");
  if (bytes.byteLength <= maximumBytes) return value;
  let end = maximumBytes;
  while (end > 0 && (bytes[end]! & 0xc0) === 0x80) end -= 1;
  return bytes.subarray(0, end).toString("utf8");
}

function cleanText(value: unknown, maximumBytes: number): string {
  return truncateUtf8(
    String(value ?? "")
      // eslint-disable-next-line no-control-regex -- stripping control characters is the point
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, " ")
      .replace(/\s+/gu, " ")
      .trim(),
    maximumBytes,
  );
}

/** History stores the page identity, not reusable secrets. */
export function normalizeBrowserHistoryUrl(value: unknown): string | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    url.username = "";
    url.password = "";
    url.hash = "";
    for (const key of new Set(url.searchParams.keys())) {
      const count = url.searchParams.getAll(key).length;
      url.searchParams.delete(key);
      for (let index = 0; index < count; index += 1) {
        url.searchParams.append(key, "[redacted]");
      }
    }
    const normalized = truncateUtf8(url.href, MAX_URL_BYTES);
    return normalized || null;
  } catch {
    return null;
  }
}

function decodeEntry(raw: string): StoredEntry | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entry = value as Record<string, unknown>;
  if (
    typeof entry.url !== "string" ||
    typeof entry.title !== "string" ||
    typeof entry.visitedAt !== "string" ||
    typeof entry.threadId !== "string"
  ) {
    return null;
  }
  if (!Number.isFinite(Date.parse(entry.visitedAt))) return null;
  const url = normalizeBrowserHistoryUrl(entry.url);
  if (!url) return null;
  return {
    url,
    title: cleanText(entry.title, MAX_TITLE_BYTES),
    visitedAt: new Date(entry.visitedAt).toISOString(),
    threadId: entry.threadId.slice(0, 128),
  };
}

/**
 * Append-only local index. A corrupt line is ignored rather than dropping the
 * whole history; a failed write never fails the browser action that produced it.
 */
export class BrowserHistoryStore {
  private readonly ready: Promise<void>;
  private entries: StoredEntry[] = [];
  private writing: Promise<void> = Promise.resolve();

  constructor(private readonly file: string) {
    this.ready = this.load();
  }

  private async load(): Promise<void> {
    let text: string;
    try {
      text = await readFile(this.file, "utf8");
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") return;
      return;
    }
    if (Buffer.byteLength(text, "utf8") > MAX_FILE_BYTES) return;
    const decoded: StoredEntry[] = [];
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      const entry = decodeEntry(line);
      if (entry) decoded.push(entry);
    }
    this.entries = decoded.slice(-MAX_ENTRIES);
  }

  async record(input: {
    readonly url: unknown;
    readonly title: unknown;
    readonly threadId: string;
  }): Promise<void> {
    const url = normalizeBrowserHistoryUrl(input.url);
    if (!url) return;
    const title =
      cleanText(input.title, MAX_TITLE_BYTES) || cleanText(new URL(url).hostname, MAX_TITLE_BYTES);
    const visitedAt = new Date().toISOString();
    const next: StoredEntry = {
      url,
      title,
      visitedAt,
      threadId: input.threadId.slice(0, 128),
    };
    const operation = this.writing.then(async () => {
      await this.ready;
      const last = this.entries.at(-1);
      if (
        last &&
        last.threadId === next.threadId &&
        last.url === next.url &&
        Date.parse(next.visitedAt) - Date.parse(last.visitedAt) < DUPLICATE_WINDOW_MS
      ) {
        return;
      }
      this.entries.push(next);
      await mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
      await appendFile(this.file, `${JSON.stringify(next)}\n`, {
        encoding: "utf8",
        mode: 0o600,
        flag: "a",
      });
      if (this.entries.length > MAX_ENTRIES) await this.rewrite();
    });
    this.writing = operation.catch(() => {});
    return operation;
  }

  async search(input: {
    readonly query?: string | undefined;
    readonly limit: number;
  }): Promise<BrowserHistoryResult> {
    await this.ready;
    await this.writing.catch(() => {});
    const query = cleanText(input.query, MAX_TITLE_BYTES).toLocaleLowerCase();
    const limit = Math.max(1, Math.min(50, Math.trunc(input.limit) || 20));
    const matching = this.entries
      .filter(
        (entry) =>
          !query ||
          entry.title.toLocaleLowerCase().includes(query) ||
          entry.url.toLocaleLowerCase().includes(query),
      )
      .toReversed();
    return {
      entries: matching.slice(0, limit).map(({ url, title, visitedAt, threadId }) => ({
        url,
        title,
        visitedAt,
        threadId,
      })),
      truncated: matching.length > limit,
    };
  }

  private async rewrite(): Promise<void> {
    this.entries = this.entries.slice(-MAX_ENTRIES);
    const temporary = join(dirname(this.file), `.browser-history-${process.pid}.tmp`);
    try {
      await writeFile(
        temporary,
        this.entries.map((entry) => `${JSON.stringify(entry)}\n`).join(""),
        { encoding: "utf8", mode: 0o600, flag: "w" },
      );
      await rename(temporary, this.file);
    } finally {
      await unlink(temporary).catch(() => {});
    }
  }
}
