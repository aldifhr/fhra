import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import {
  PROJECT_MEMORY_CONTEXT_MAX_CHARS,
  PROJECT_MEMORY_MAX_ENTRIES,
  formatProjectMemoryContext,
  projectMemoryFilePath,
  readProjectMemoryEntries,
  recordProjectMemoryEntry,
  type ProjectMemoryEntry,
} from "./store.ts";

const entry = (index: number, patch: Partial<ProjectMemoryEntry> = {}): ProjectMemoryEntry => ({
  threadId: `thread-${index}`,
  turnId: `turn-${index}`,
  assistantMessageId: `message-${index}`,
  title: `Thread ${index}`,
  text: `Note ${index}`,
  createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
  ...patch,
});

function withTempState(run: (stateDir: string) => Promise<void>) {
  const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), "fhra-project-memory-"));
  return Effect.runPromise(
    Effect.tryPromise(() => run(stateDir)).pipe(
      Effect.ensuring(Effect.sync(() => fs.rmSync(stateDir, { recursive: true, force: true }))),
    ),
  );
}

describe("project memory store", () => {
  it("records entries and reads the newest first", async () => {
    await withTempState(async (stateDir) => {
      for (let index = 0; index < 3; index += 1) {
        const recorded = await Effect.runPromise(
          recordProjectMemoryEntry({ stateDir, projectId: "project-1", entry: entry(index) }),
        );
        expect(recorded).toBe(true);
      }
      const entries = await Effect.runPromise(
        readProjectMemoryEntries({ stateDir, projectId: "project-1", limit: 2 }),
      );
      expect(entries.map((row) => row.assistantMessageId)).toEqual(["message-2", "message-1"]);
    });
  });

  it("does not record the same assistant message twice", async () => {
    await withTempState(async (stateDir) => {
      await Effect.runPromise(
        recordProjectMemoryEntry({ stateDir, projectId: "project-1", entry: entry(0) }),
      );
      const recorded = await Effect.runPromise(
        recordProjectMemoryEntry({
          stateDir,
          projectId: "project-1",
          entry: entry(0, { text: "Replacement" }),
        }),
      );
      expect(recorded).toBe(false);
      const entries = await Effect.runPromise(
        readProjectMemoryEntries({ stateDir, projectId: "project-1" }),
      );
      expect(entries.map((row) => row.text)).toEqual(["Note 0"]);
    });
  });

  it("tolerates corrupt lines and keeps the newest bounded entries", async () => {
    await withTempState(async (stateDir) => {
      const filePath = projectMemoryFilePath(stateDir, "project-1");
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const seeded = Array.from({ length: PROJECT_MEMORY_MAX_ENTRIES }, (_, index) =>
        JSON.stringify(entry(index, { text: "y".repeat(700) })),
      );
      fs.writeFileSync(filePath, `${seeded.join("\n")}\n{not json}\n`);
      const added = await Effect.runPromise(
        recordProjectMemoryEntry({
          stateDir,
          projectId: "project-1",
          entry: entry(PROJECT_MEMORY_MAX_ENTRIES),
        }),
      );
      expect(added).toBe(true);
      const entries = await Effect.runPromise(
        readProjectMemoryEntries({
          stateDir,
          projectId: "project-1",
          limit: PROJECT_MEMORY_MAX_ENTRIES + 10,
        }),
      );
      expect(entries).toHaveLength(PROJECT_MEMORY_MAX_ENTRIES);
      expect(entries[0]?.assistantMessageId).toBe(`message-${PROJECT_MEMORY_MAX_ENTRIES}`);
      expect(entries.every((row) => row.text.length <= 600)).toBe(true);
    });
  });

  it("formats a bounded, caveated prompt block", async () => {
    await withTempState(async (stateDir) => {
      for (let index = 0; index < 12; index += 1) {
        await Effect.runPromise(
          recordProjectMemoryEntry({
            stateDir,
            projectId: "project-1",
            entry: entry(index, { title: "Long thread title", text: "z".repeat(580) }),
          }),
        );
      }
      const entries = await Effect.runPromise(
        readProjectMemoryEntries({ stateDir, projectId: "project-1" }),
      );
      const block = formatProjectMemoryContext(entries);
      expect(block).toContain("## Project memory (earlier completed turns)");
      expect(block).toContain("possibly stale context");
      expect(block.length).toBeLessThanOrEqual(
        PROJECT_MEMORY_CONTEXT_MAX_CHARS + 400, // header is outside the entry budget
      );
      expect(block.split("\n").filter((line) => line.startsWith("- ")).length).toBeLessThanOrEqual(
        8,
      );
      expect(formatProjectMemoryContext([])).toBe("");
    });
  });

  it("keeps only the newest note per thread in the prompt block", async () => {
    await withTempState(async (stateDir) => {
      await Effect.runPromise(
        recordProjectMemoryEntry({
          stateDir,
          projectId: "project-1",
          entry: entry(0, { threadId: "thread-a", text: "Older note" }),
        }),
      );
      await Effect.runPromise(
        recordProjectMemoryEntry({
          stateDir,
          projectId: "project-1",
          entry: entry(1, { threadId: "thread-a", text: "Newer note" }),
        }),
      );
      const entries = await Effect.runPromise(
        readProjectMemoryEntries({ stateDir, projectId: "project-1" }),
      );
      const block = formatProjectMemoryContext(entries);
      expect(block).toContain("Newer note");
      expect(block).not.toContain("Older note");
      expect(block.split("\n").filter((line) => line.startsWith("- "))).toHaveLength(1);
    });
  });

  it("returns no entries for an unknown project", async () => {
    await withTempState(async (stateDir) => {
      await expect(
        Effect.runPromise(readProjectMemoryEntries({ stateDir, projectId: "missing", limit: 10 })),
      ).resolves.toEqual([]);
    });
  });
});
