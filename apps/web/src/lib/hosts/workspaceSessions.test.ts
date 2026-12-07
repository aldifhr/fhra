import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ExecutionEnvironmentDescriptor } from "@fhra/contracts";

const descriptor = {
  environmentId: "local",
  channel: "dev",
  capabilities: { remoteConnections: true },
} as ExecutionEnvironmentDescriptor;
const host = (environmentId: string) => ({
  hostId: `host-${environmentId}`,
  hostName: "Same name",
  wsPath: `/ws/remote/${environmentId}`,
  executionScope: {
    environmentId,
    accountAuthority: "https://account.example",
    userId: "alice",
    organizationId: "org",
    channel: "dev" as const,
  },
});

beforeEach(() => {
  vi.resetModules();
  const values = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

async function registry() {
  const context = await import("./executionContext");
  context.initializeExecutionContext({
    controller: descriptor,
    execution: descriptor,
    remote: null,
  });
  return import("./workspaceSessions");
}

describe("workspace connection recovery", () => {
  it("resumes the same workspace only after a verified connect", async () => {
    const api = await registry();
    const initial = api.addWorkspaceSession(host("one"));
    const resumeConnection = vi.fn();
    const summary = { state: "closed" as const, path: "/same-thread", projects: [], threads: [] };
    api.updateWorkspaceSession("one", { resumeConnection, summary });
    const existing = api.readWorkspaceSessions()[0]!;
    expect(api.addWorkspaceSession(host("one"))).toBe(existing);
    expect(resumeConnection).toHaveBeenCalledOnce();
    expect(api.readWorkspaceSessions()[0]?.host).toBe(initial.host);
    expect(api.readWorkspaceSessions()[0]?.summary).toBe(summary);
    expect(() => api.addWorkspaceSession({ ...host("one"), hostId: "another-host" })).toThrow(
      /identity changed/,
    );
    expect(resumeConnection).toHaveBeenCalledOnce();
  });
});

describe("failed workspace frames", () => {
  it("remounts a failed frame when the session is resumed", async () => {
    const api = await registry();
    api.addWorkspaceSession(host("one"));
    api.updateWorkspaceSession("one", { error: "This computer is unavailable." });
    let session = api.readWorkspaceSessions()[0]!;
    api.resumeWorkspaceSession(session);
    session = api.readWorkspaceSessions()[0]!;
    expect(session.frameGeneration).toBe(1);
    expect(session.error).toBeUndefined();

    api.updateWorkspaceSession("one", { error: "Still asleep" });
    session = api.readWorkspaceSessions()[0]!;
    api.resumeWorkspaceSession(session);
    session = api.readWorkspaceSessions()[0]!;
    expect(session.frameGeneration).toBe(2);
    expect(session.error).toBeUndefined();
  });

  it("remounts a failed frame when its computer is connected again from Connections", async () => {
    const api = await registry();
    api.addWorkspaceSession(host("one"));
    api.updateWorkspaceSession("one", { error: "This computer is unavailable." });
    const session = api.addWorkspaceSession(host("one"));
    expect(session.frameGeneration).toBe(1);
    expect(session.error).toBeUndefined();
    expect(api.readWorkspaceSessions()).toEqual([session]);
  });
});

describe("workspace ownership", () => {
  it.each(["offline", "removed", "frame replaced", "host replaced"])(
    "rejects captured sidebar actions after the owner is %s",
    async (change) => {
      const api = await registry();
      api.addWorkspaceSession(host("one"));
      const navigation = {
        browseFolders: vi.fn(),
        createProject: vi.fn(),
        newChat: vi.fn(),
        createChat: vi.fn(),
        openTerminal: vi.fn(),
        openProject: vi.fn(),
        navigate: vi.fn(),
        recover: vi.fn(),
      };
      const summary = { state: "open" as const, path: "/", projects: [], threads: [] };
      api.updateWorkspaceSession("one", { navigation, summary });
      const captured = api.readWorkspaceSessions()[0]!;
      expect(api.readAvailableWorkspaceNavigation(captured)).toBe(navigation);
      if (change === "offline")
        api.updateWorkspaceSession("one", { summary: { ...summary, state: "closed" } });
      if (change === "removed" || change === "host replaced")
        api.removeWorkspaceSession("host-one");
      if (change === "host replaced") {
        api.addWorkspaceSession(host("one"));
        api.updateWorkspaceSession("one", { navigation, summary });
      }
      if (change === "frame replaced")
        api.updateWorkspaceSession("one", { navigation: { ...navigation } });
      expect(api.readAvailableWorkspaceNavigation(captured)).toBeUndefined();
      if (change !== "removed" && change !== "offline")
        expect(api.readAvailableWorkspaceNavigation(api.readWorkspaceSessions()[0]!)).toBeDefined();
    },
  );

  it("keeps navigation bound to its owner and ignores late updates from a removed host", async () => {
    const api = await registry();
    api.addWorkspaceSession(host("one"));
    api.addWorkspaceSession(host("two"));
    const first = {
      browseFolders: vi.fn(),
      createProject: vi.fn(),
      newChat: vi.fn(),
      createChat: vi.fn(),
      openTerminal: vi.fn(),
      openProject: vi.fn(),
      navigate: vi.fn(),
      recover: vi.fn(),
    };
    const second = {
      browseFolders: vi.fn(),
      createProject: vi.fn(),
      newChat: vi.fn(),
      createChat: vi.fn(),
      openTerminal: vi.fn(),
      openProject: vi.fn(),
      navigate: vi.fn(),
      recover: vi.fn(),
    };
    api.updateWorkspaceSession("one", { navigation: first });
    api.updateWorkspaceSession("two", { navigation: second });
    const captured = await api.waitForWorkspaceNavigation("one");
    api.updateWorkspaceSession("two", { error: "offline" });
    await captured.newChat("same-id");
    expect(first.newChat).toHaveBeenCalledWith("same-id");
    expect(second.newChat).not.toHaveBeenCalled();
    api.removeWorkspaceSession("host-two");
    api.updateWorkspaceSession("two", { navigation: second });
    expect(api.readWorkspaceSessions()).toHaveLength(1);
    expect(api.readWorkspaceSessions()[0]?.navigation).toBe(first);
  });

  it("does not replace an environment with a different identity or restore credentials", async () => {
    const api = await registry();
    api.addWorkspaceSession({ ...host("one"), extraSecret: "must-not-persist" } as ReturnType<
      typeof host
    >);
    expect(() =>
      api.addWorkspaceSession({
        ...host("one"),
        executionScope: { ...host("one").executionScope, userId: "bob" },
      }),
    ).toThrow(/identity changed/);
    expect(JSON.stringify(api.readWorkspaceSessions())).not.toContain("must-not-persist");
    expect(
      api.parseWorkspaceHost({ ...host("bad"), wsPath: "https://other.example/ws" }),
    ).toBeNull();
    expect(api.parseWorkspaceHost({ ...host("bad"), executionScope: undefined })).toBeNull();
  });

  it("removes the session even when draft recovery fails", async () => {
    const api = await registry();
    api.addWorkspaceSession(host("one"));
    api.addWorkspaceSession(host("two"));
    api.updateWorkspaceSession("one", {
      navigation: {
        browseFolders: vi.fn(),
        createProject: vi.fn(),
        newChat: vi.fn(),
        createChat: vi.fn(),
        openTerminal: vi.fn(),
        openProject: vi.fn(),
        navigate: vi.fn(),
        recover: () => {
          throw new Error("storage unavailable");
        },
      },
    });
    expect(() => api.removeWorkspaceSession("host-one")).toThrow("storage unavailable");
    expect(api.readWorkspaceSessions()).toHaveLength(2);
    api.removeWorkspaceSession("host-two");
    expect(api.readWorkspaceSessions()).toHaveLength(1);
  });
});

const navigation = () => ({
  browseFolders: vi.fn(),
  createProject: vi.fn(),
  newChat: vi.fn(),
  createChat: vi.fn().mockResolvedValue(undefined),
  openTerminal: vi.fn(),
  openProject: vi.fn(),
  navigate: vi.fn(),
  recover: vi.fn(),
});

describe("selected workspace commands", () => {
  const summary = { state: "open" as const, path: "/thread", projects: [], threads: [] };

  it.each(["loading", "offline", "removed"] as const)(
    "refuses creation while the selected owner is %s instead of falling back locally",
    async (state) => {
      const api = await registry();
      const commands = await import("./workspaceCommands");
      api.addWorkspaceSession(host("one"));
      const remote = navigation();
      if (state !== "loading") api.updateWorkspaceSession("one", { navigation: remote, summary });
      if (state === "offline")
        api.updateWorkspaceSession("one", { summary: { ...summary, state: "closed" } });
      if (state === "removed") api.removeWorkspaceSession("host-one");
      await expect(
        commands.dispatchSelectedWorkspaceChatCreation("chat.newChat", "/remote?environment=one"),
      ).rejects.toThrow("Reconnect this computer");
      expect(() =>
        commands.dispatchSelectedWorkspaceTerminalCreation("/remote?environment=one"),
      ).toThrow("Reconnect this computer");
      expect(remote.createChat).not.toHaveBeenCalled();
      expect(remote.openTerminal).not.toHaveBeenCalled();
    },
  );
});
