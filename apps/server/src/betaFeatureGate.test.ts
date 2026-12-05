// FILE: betaFeatureGate.test.ts
// Purpose: Verify the server host's shared feature policy: saved Inbox recaps ship on every
//          flavor, and Canvas ships on every flavor and always adds a linked chat's turn context.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { ThreadId } from "@fhra/contracts";
import {
  FHRA_BETA_BUNDLE_ID,
  FHRA_DESKTOP_BUNDLE_ID_ENV,
  FHRA_PRODUCTION_BUNDLE_ID,
} from "@fhra/shared/desktopIdentity";
import { ACCOUNT_INBOX_BETA_FEATURE, DESIGN_CANVAS_BETA_FEATURE } from "@fhra/shared/betaFeatures";

const directories: string[] = [];
afterEach(async () => {
  vi.unstubAllEnvs();
  vi.resetModules();
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

it.each([
  [FHRA_PRODUCTION_BUNDLE_ID, true],
  [FHRA_BETA_BUNDLE_ID, true],
] as const)("allows saved Inbox recaps on the host bundle (%s)", async (bundleId, enabled) => {
  vi.stubEnv(FHRA_DESKTOP_BUNDLE_ID_ENV, bundleId);
  vi.resetModules();
  const { isServerBetaFeatureEnabled } = await import("./betaFeatureGate");
  expect(isServerBetaFeatureEnabled(ACCOUNT_INBOX_BETA_FEATURE)).toBe(enabled);
});

it.each([FHRA_PRODUCTION_BUNDLE_ID, FHRA_BETA_BUNDLE_ID] as const)(
  "ships Canvas on the host bundle and adds canvas context to a linked chat (%s)",
  async (bundleId) => {
    vi.stubEnv(FHRA_DESKTOP_BUNDLE_ID_ENV, bundleId);
    vi.resetModules();
    const { isServerBetaFeatureEnabled } = await import("./betaFeatureGate");
    expect(isServerBetaFeatureEnabled(DESIGN_CANVAS_BETA_FEATURE)).toBe(true);
    // A chat linked to a work, as an agent's fhra_create_canvas leaves it.
    const directory = await mkdtemp(path.join(tmpdir(), "fhra-canvas-gate-"));
    directories.push(directory);
    const threadId = ThreadId.makeUnsafe("linked-chat");
    const { makeCanvasLibraryStore } = await import("./canvasLibraryStore");
    await makeCanvasLibraryStore(directory).create(
      { id: "work", title: "Work" },
      undefined,
      threadId,
    );
    const { canvasTurnContext } = await import("./canvasTurnContext");
    expect(await canvasTurnContext(directory, threadId)).toContain('workId="work"');
  },
);
