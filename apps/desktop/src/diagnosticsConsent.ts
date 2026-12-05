// Remote-only diagnostics consent. Beta diagnostics stay automatic; Stable never sends.
// The choice is installation-local and never follows the account.
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MAX_CONSENT_BYTES = 4 * 1024;
const LEGACY_PRODUCT_DIRECTORY = "product-analytics";

type StoredConsent = { enabled: boolean };

function readConsent(path: string): StoredConsent | null {
  try {
    if (statSync(path).size > MAX_CONSENT_BYTES) return null;
    const value: unknown = JSON.parse(readFileSync(path, "utf8"));
    return value !== null &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      typeof (value as { enabled?: unknown }).enabled === "boolean"
      ? { enabled: (value as { enabled: boolean }).enabled }
      : null;
  } catch {
    return null;
  }
}

function writeConsent(path: string, enabled: boolean): void {
  const directory = join(path, "..");
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const staging = `${path}.tmp-${process.pid}`;
  try {
    writeFileSync(staging, JSON.stringify({ enabled }), { encoding: "utf8", mode: 0o600 });
    renameSync(staging, path);
  } finally {
    try {
      rmSync(staging, { force: true });
    } catch {
      // Best effort.
    }
  }
}

/** Removes every local artifact from the retired product-analytics sender. */
export function removeLegacyProductAnalyticsData(homeDir: string): void {
  try {
    rmSync(join(homeDir, LEGACY_PRODUCT_DIRECTORY), { recursive: true, force: true });
  } catch {
    // A locked file must not prevent startup.
  }
}

export class DiagnosticsConsent {
  private readonly path: string;
  private readonly legacyPath: string;
  private readonly defaultEnabled: boolean;
  private readonly listeners = new Set<(enabled: boolean) => void>();
  private enabled = false;
  private initialized = false;
  private disposed = false;

  constructor(input: { homeDir: string; defaultEnabled?: boolean }) {
    this.path = join(input.homeDir, "diagnostics", "consent.json");
    this.legacyPath = join(input.homeDir, LEGACY_PRODUCT_DIRECTORY, "consent.json");
    this.defaultEnabled = input.defaultEnabled === true;
  }

  initialize(): void {
    if (this.initialized || this.disposed) return;
    this.initialized = true;
    const saved = readConsent(this.path);
    if (saved) {
      this.enabled = saved.enabled;
      return;
    }
    // Preserve a Remote install's saved opt-out from the retired product switch.
    const legacy = readConsent(this.legacyPath);
    this.enabled = legacy?.enabled ?? this.defaultEnabled;
    if (legacy) {
      try {
        writeConsent(this.path, this.enabled);
      } catch {
        // The in-memory choice still applies for this run.
      }
    }
  }

  getState(): { enabled: boolean } {
    return { enabled: this.enabled };
  }

  onChange(listener: (enabled: boolean) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  setEnabled(value: unknown): { enabled: boolean } {
    if (this.disposed) throw new Error("Diagnostics consent is shutting down");
    if (!this.initialized) throw new Error("Diagnostics consent has not been initialized");
    if (typeof value !== "boolean" || value === this.enabled) return this.getState();
    this.enabled = value;
    writeConsent(this.path, value);
    for (const listener of this.listeners) {
      try {
        listener(value);
      } catch {
        // A listener never changes the user's choice.
      }
    }
    return this.getState();
  }

  dispose(): void {
    this.disposed = true;
    this.listeners.clear();
  }
}
