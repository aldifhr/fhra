import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";

import { DiagnosticsConsent, removeLegacyProductAnalyticsData } from "./diagnosticsConsent";

const roots: string[] = [];

function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "fhra-diagnostics-consent-"));
  roots.push(root);
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

it("defaults off and persists an explicit choice", () => {
  const homeDir = makeRoot();
  const consent = new DiagnosticsConsent({ homeDir });
  consent.initialize();
  expect(consent.getState()).toEqual({ enabled: false });

  const changes: boolean[] = [];
  consent.onChange((enabled) => changes.push(enabled));
  expect(consent.setEnabled(true)).toEqual({ enabled: true });
  expect(changes).toEqual([true]);
  expect(JSON.parse(readFileSync(join(homeDir, "diagnostics", "consent.json"), "utf8"))).toEqual({
    enabled: true,
  });

  const restarted = new DiagnosticsConsent({ homeDir });
  restarted.initialize();
  expect(restarted.getState()).toEqual({ enabled: true });
});

it("migrates a saved Remote product switch and ignores malformed files", () => {
  const homeDir = makeRoot();
  mkdirSync(join(homeDir, "product-analytics"));
  writeFileSync(
    join(homeDir, "product-analytics", "consent.json"),
    JSON.stringify({ enabled: false }),
  );
  const consent = new DiagnosticsConsent({ homeDir, defaultEnabled: true });
  consent.initialize();
  expect(consent.getState()).toEqual({ enabled: false });
  expect(readFileSync(join(homeDir, "diagnostics", "consent.json"), "utf8")).toBe(
    JSON.stringify({ enabled: false }),
  );

  const malformed = makeRoot();
  mkdirSync(join(malformed, "diagnostics"));
  writeFileSync(join(malformed, "diagnostics", "consent.json"), "not json");
  const fallback = new DiagnosticsConsent({ homeDir: malformed, defaultEnabled: true });
  fallback.initialize();
  expect(fallback.getState()).toEqual({ enabled: true });
});

it("removes every retired product-analytics artifact", () => {
  const homeDir = makeRoot();
  const legacy = join(homeDir, "product-analytics");
  mkdirSync(legacy);
  writeFileSync(join(legacy, "consent.json"), JSON.stringify({ enabled: true }));
  writeFileSync(join(legacy, "reliability.json"), "[]");

  removeLegacyProductAnalyticsData(homeDir);

  expect(existsSync(legacy)).toBe(false);
});
