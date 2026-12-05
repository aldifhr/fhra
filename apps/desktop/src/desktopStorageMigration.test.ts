import * as FS from "node:fs";
import * as OS from "node:os";
import * as Path from "node:path";

import { describe, expect, it } from "vitest";

import {
  acknowledgeFhraStorageSnapshot,
  readFhraStorageSnapshot,
  FHRA_STORAGE_SNAPSHOT_MAX_BYTES,
  validateFhraStorageSnapshot,
} from "./desktopStorageMigration";

const snapshot = () => ({
  version: 1 as const,
  exportedAt: "2026-07-09T00:00:00.000Z",
  entries: {
    "fhra:theme": "dark",
    "fhra.openUsage.enabled": "true",
  },
});

describe("desktopStorageMigration", () => {
  it("reads a legacy snapshot and removes it after acknowledgement", async () => {
    const directory = FS.mkdtempSync(Path.join(OS.tmpdir(), "fhra-storage-migration-"));
    const target = Path.join(directory, "snapshot.json");
    try {
      FS.writeFileSync(target, `${JSON.stringify(snapshot())}\n`);
      expect(readFhraStorageSnapshot(target)).toEqual(snapshot());

      await acknowledgeFhraStorageSnapshot(target);
      expect(readFhraStorageSnapshot(target)).toBeNull();
    } finally {
      FS.rmSync(directory, { recursive: true, force: true });
    }
  });

  it("rejects malformed, disallowed, and oversized snapshots", () => {
    expect(validateFhraStorageSnapshot({ version: 1 })).toBeNull();
    expect(
      validateFhraStorageSnapshot({
        ...snapshot(),
        entries: { "foreign:theme": "dark" },
      }),
    ).toBeNull();
    expect(
      validateFhraStorageSnapshot({
        ...snapshot(),
        entries: { "fhra:large": "x".repeat(FHRA_STORAGE_SNAPSHOT_MAX_BYTES) },
      }),
    ).toBeNull();
  });

  it("accepts renderer snapshots containing large composer drafts", () => {
    const largeDraft = "x".repeat(2 * 1024 * 1024);

    expect(
      validateFhraStorageSnapshot({
        ...snapshot(),
        entries: { "fhra:composer-drafts:v1": largeDraft },
      })?.entries["fhra:composer-drafts:v1"],
    ).toBe(largeDraft);
  });

  it("treats missing and malformed files as absent", () => {
    const directory = FS.mkdtempSync(Path.join(OS.tmpdir(), "fhra-storage-migration-"));
    const target = Path.join(directory, "snapshot.json");
    try {
      expect(readFhraStorageSnapshot(target)).toBeNull();
      FS.writeFileSync(target, "not json");
      expect(readFhraStorageSnapshot(target)).toBeNull();
    } finally {
      FS.rmSync(directory, { recursive: true, force: true });
    }
  });
});
