import assert from "node:assert/strict";
import { homedir } from "node:os";
import path from "node:path";

import type { ProviderInstanceId, ProviderStartOptions } from "@fhra/contracts";
import { it, vi } from "vitest";

import { claudeIsolatedHomePath } from "./claudeEnvironment";
import {
  claudeAccountSessionStore,
  claudeHistoricalSessionChildEnvironment,
  claudeHistoricalSessionEnvironment,
} from "./claudeSessionStore";

it("expands instance Claude homes for historical-session imports", () => {
  const environment = claudeHistoricalSessionEnvironment({
    claudeAgent: {
      homePath: "~/claude-work",
      environment: { CLAUDE_IMPORT_TEST: "1" },
    },
  } satisfies ProviderStartOptions);

  assert.equal(environment?.HOME, path.join(homedir(), "claude-work"));
  assert.equal(environment?.CLAUDE_IMPORT_TEST, "1");
});

it("expands instance Claude homes against the configured Fhra home", () => {
  const environment = claudeHistoricalSessionEnvironment(
    {
      claudeAgent: {
        homePath: "~/claude-work",
        environment: { CLAUDE_IMPORT_TEST: "1" },
      },
    } satisfies ProviderStartOptions,
    { homeDir: "/fhra/home" },
  );

  assert.equal(environment?.HOME, path.join("/fhra/home", "claude-work"));
  assert.equal(environment?.CLAUDE_IMPORT_TEST, "1");
});

it("scopes environment-only Claude imports to the selected provider instance", () => {
  const isolationRootDir = "/fhra/userdata";
  const providerInstanceId = "claude_work" as ProviderInstanceId;
  const environment = claudeHistoricalSessionEnvironment(
    {
      claudeAgent: {
        environment: { ANTHROPIC_AUTH_TOKEN: "work-token" },
      },
    } satisfies ProviderStartOptions,
    {
      homeDir: "/fhra/home",
      isolationRootDir,
      providerInstanceId,
    },
  );

  const accountHome = claudeIsolatedHomePath({ isolationRootDir, providerInstanceId });
  if (process.platform === "darwin") {
    assert.equal(environment?.HOME, "/fhra/home");
    assert.equal(environment?.CLAUDE_CONFIG_DIR, path.join(accountHome, ".claude"));
    assert.equal(environment?.CLAUDE_SECURESTORAGE_CONFIG_DIR, environment?.CLAUDE_CONFIG_DIR);
  } else {
    assert.equal(environment?.HOME, accountHome);
  }
  assert.equal(environment?.ANTHROPIC_AUTH_TOKEN, "work-token");
});

it("does not remerge ambient credentials into Claude import child environments", () => {
  const original = process.env.ANTHROPIC_API_KEY;
  vi.stubEnv("ELECTRON_RUN_AS_NODE", undefined);
  process.env.ANTHROPIC_API_KEY = "ambient-key";
  try {
    const environment: NodeJS.ProcessEnv = claudeHistoricalSessionChildEnvironment({
      HOME: "/tmp/fhra-claude-import",
    });

    assert.deepEqual(environment, { HOME: "/tmp/fhra-claude-import" });
    assert.equal((environment as NodeJS.ProcessEnv)["ANTHROPIC_API_KEY"], undefined);
  } finally {
    vi.unstubAllEnvs();
    if (original === undefined) {
      delete process.env.ANTHROPIC_API_KEY;
    } else {
      process.env.ANTHROPIC_API_KEY = original;
    }
  }
});

it("restores Electron Node mode only for the trusted Claude metadata helper", () => {
  vi.stubEnv("ELECTRON_RUN_AS_NODE", "1");
  vi.stubEnv("ANTHROPIC_API_KEY", "ambient-key");
  vi.stubEnv("FHRA_AUTH_TOKEN", "ambient-owner-token");
  vi.stubEnv("NODE_OPTIONS", "--require=/untrusted/ambient.cjs");
  try {
    const accountEnvironment = claudeHistoricalSessionEnvironment({
      claudeAgent: {
        homePath: "/fhra/claude-import-account",
        environment: { ANTHROPIC_AUTH_TOKEN: "selected-account-token" },
      },
    });
    assert.ok(accountEnvironment);
    const before = { ...accountEnvironment };
    assert.equal(accountEnvironment.ELECTRON_RUN_AS_NODE, undefined);

    const childEnvironment = claudeHistoricalSessionChildEnvironment(accountEnvironment);

    assert.equal(childEnvironment.ELECTRON_RUN_AS_NODE, "1");
    assert.equal(childEnvironment.ANTHROPIC_AUTH_TOKEN, "selected-account-token");
    assert.equal(childEnvironment.ANTHROPIC_API_KEY, undefined);
    assert.equal(childEnvironment.FHRA_AUTH_TOKEN, undefined);
    assert.equal(childEnvironment.NODE_OPTIONS, undefined);
    assert.equal(childEnvironment.HOME, accountEnvironment.HOME);
    assert.deepEqual(accountEnvironment, before);
  } finally {
    vi.unstubAllEnvs();
  }
});

it("reads the server's own store in process and another account's through a child", () => {
  vi.stubEnv("CLAUDE_CONFIG_DIR", "/fhra/ambient/.claude");
  try {
    assert.deepEqual(claudeAccountSessionStore({ CLAUDE_CONFIG_DIR: "/fhra/ambient/.claude" }), {
      configDir: path.resolve("/fhra/ambient/.claude"),
      environment: undefined,
    });
    const work = { HOME: "/fhra/work-home" };
    assert.deepEqual(claudeAccountSessionStore(work), {
      configDir: path.resolve("/fhra/work-home/.claude"),
      environment: work,
    });
  } finally {
    vi.unstubAllEnvs();
  }
});
