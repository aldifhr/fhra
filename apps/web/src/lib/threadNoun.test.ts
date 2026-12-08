// FILE: threadNoun.test.ts
// Purpose: Locks the noun each row uses: a chat with no project, a thread inside one.
// Layer: Web UI helper tests

import { describe, expect, it } from "vitest";

import { threadNounForProject, threadNounLabel } from "./threadNoun";

const HOME_DIR = "/Users/someone";
const CHAT_WORKSPACE_ROOT = `${HOME_DIR}/chats`;
const PATHS = { homeDir: HOME_DIR, chatWorkspaceRoot: CHAT_WORKSPACE_ROOT };

function makeProject(input: { kind: "chat" | "group" | "project"; cwd: string }) {
  return { cwd: input.cwd, kind: input.kind, name: "Name", remoteName: "remote" };
}

describe("threadNounForProject", () => {
  it("names the hidden home-chat container a chat", () => {
    expect(
      threadNounForProject(
        makeProject({ kind: "chat", cwd: `${CHAT_WORKSPACE_ROOT}/2026-12-06/new-thread` }),
        PATHS,
      ),
    ).toBe("chat");
    expect(
      threadNounForProject(makeProject({ kind: "chat", cwd: "/tmp/new-thread" }), {
        homeDir: null,
      }),
    ).toBe("chat");
  });

  it("names project and hub conversations threads", () => {
    expect(
      threadNounForProject(
        makeProject({ kind: "project", cwd: `${HOME_DIR}/landing-page` }),
        PATHS,
      ),
    ).toBe("thread");
    expect(
      threadNounForProject(makeProject({ kind: "group", cwd: `${HOME_DIR}/groups/alpha` }), PATHS),
    ).toBe("thread");
    expect(threadNounForProject(null, PATHS)).toBe("thread");
  });
});

describe("threadNounLabel", () => {
  it("reads as the row's noun", () => {
    expect(threadNounLabel("chat")).toBe("chat");
    expect(threadNounLabel("thread")).toBe("thread");
  });
});
