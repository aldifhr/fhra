// FILE: desktopStorageMigration.ts
// Purpose: Reads and acknowledges a validated browser-storage handoff from older desktop builds.
// Layer: Desktop main-process utility

import * as FS from "node:fs";
import * as Path from "node:path";

import type { FhraStorageSnapshot } from "@fhra/contracts";

export const FHRA_STORAGE_SNAPSHOT_FILE_NAME = "fhra-storage-origin-v1.json";
export const FHRA_STORAGE_SNAPSHOT_MAX_BYTES = 16 * 1024 * 1024;
export const FHRA_STORAGE_SNAPSHOT_MAX_ENTRIES = 2_048;
export const FHRA_STORAGE_SNAPSHOT_MAX_KEY_LENGTH = 512;
export const FHRA_STORAGE_SNAPSHOT_MAX_VALUE_LENGTH = 16 * 1024 * 1024;

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

export function isFhraStorageKey(key: string): boolean {
  return key.startsWith("fhra:") || key.startsWith("fhra.");
}

export function validateFhraStorageSnapshot(value: unknown): FhraStorageSnapshot | null {
  if (!isPlainRecord(value) || value.version !== 1 || !isPlainRecord(value.entries)) {
    return null;
  }
  if (typeof value.exportedAt !== "string" || !Number.isFinite(Date.parse(value.exportedAt))) {
    return null;
  }

  const entries = Object.entries(value.entries);
  if (entries.length > FHRA_STORAGE_SNAPSHOT_MAX_ENTRIES) {
    return null;
  }
  for (const [key, entryValue] of entries) {
    if (
      !isFhraStorageKey(key) ||
      key.length === 0 ||
      key.length > FHRA_STORAGE_SNAPSHOT_MAX_KEY_LENGTH ||
      typeof entryValue !== "string" ||
      entryValue.length > FHRA_STORAGE_SNAPSHOT_MAX_VALUE_LENGTH
    ) {
      return null;
    }
  }

  const snapshot = value as unknown as FhraStorageSnapshot;
  try {
    if (Buffer.byteLength(JSON.stringify(snapshot), "utf8") > FHRA_STORAGE_SNAPSHOT_MAX_BYTES) {
      return null;
    }
  } catch {
    return null;
  }
  return snapshot;
}

export function resolveFhraStorageSnapshotPath(userDataPath: string): string {
  return Path.join(userDataPath, FHRA_STORAGE_SNAPSHOT_FILE_NAME);
}

export function readFhraStorageSnapshot(snapshotPath: string): FhraStorageSnapshot | null {
  try {
    const stats = FS.statSync(snapshotPath);
    if (!stats.isFile() || stats.size > FHRA_STORAGE_SNAPSHOT_MAX_BYTES) {
      return null;
    }
    return validateFhraStorageSnapshot(JSON.parse(FS.readFileSync(snapshotPath, "utf8")));
  } catch {
    return null;
  }
}

export async function acknowledgeFhraStorageSnapshot(snapshotPath: string): Promise<void> {
  await FS.promises.rm(snapshotPath, { force: true }).catch(() => undefined);
}
