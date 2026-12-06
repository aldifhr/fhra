// FILE: threadRoutes.test.ts
// Purpose: Locks the chat routes: `/chat/:chatId`, the project page's
//          `/project/:projectId/thread/:threadId`, and `/threads/:threadId` only forwarding.
// Layer: Web routing helper tests
// Depends on: the generated route tree

import { ProjectId, ThreadId, type ProjectKind } from "@fhra/contracts";
import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "../routeTree.gen";
import {
  projectPageIdForChat,
  projectThreadRoutePathname,
  projectThreadRouteTarget,
  threadRoutePathname,
  threadRouteTarget,
} from "./threadRoutes";

describe("threadRoutePathname and threadRouteTarget", () => {
  it("puts every chat on `/chat`", () => {
    const threadId = ThreadId.makeUnsafe("thread-a");

    expect(threadRoutePathname(threadId)).toBe("/chat/thread-a");
    expect(threadRouteTarget(threadId)).toEqual({
      to: "/chat/$chatId",
      params: { chatId: threadId },
    });
  });
});

describe("projectPageIdForChat", () => {
  it("moves only an ordinary project's chats under that project's page", () => {
    const id = ProjectId.makeUnsafe("project-a");

    expect(projectPageIdForChat({ id, kind: "project" })).toBe(id);
    for (const kind of ["chat", "studio", "group"] as const satisfies ProjectKind[]) {
      expect(projectPageIdForChat({ id, kind })).toBeNull();
    }
    expect(projectPageIdForChat(null)).toBeNull();
    expect(projectPageIdForChat(undefined)).toBeNull();
  });
});

describe("projectThreadRoutePathname and projectThreadRouteTarget", () => {
  it("keeps the project in the chat's URL", () => {
    const projectId = ProjectId.makeUnsafe("project-a");
    const threadId = ThreadId.makeUnsafe("thread-a");

    expect(projectThreadRoutePathname(projectId, threadId)).toBe(
      "/project/project-a/thread/thread-a",
    );
    expect(projectThreadRouteTarget(projectId, threadId)).toEqual({
      to: "/project/$projectId/thread/$threadId",
      params: { projectId, threadId },
    });
  });
});

describe("thread routes", () => {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/"] }),
    context: { queryClient: new QueryClient() },
    // Node has no document; keep the client store the app subscribes to.
    isServer: false,
    origin: "http://localhost",
  });

  it("matches the chat route", () => {
    expect(router.matchRoutes("/chat/unknown").at(-1)?.params).toEqual({ chatId: "unknown" });
  });

  it("keeps old `/threads` links matching the forwarding route", () => {
    expect(router.matchRoutes("/threads/unknown").at(-1)?.params).toEqual({
      threadId: "unknown",
    });
  });

  it("matches a project page's thread route", () => {
    expect(router.matchRoutes("/project/project-a/thread/thread-a").at(-1)?.params).toEqual({
      projectId: "project-a",
      threadId: "thread-a",
    });
  });

  it("forwards an old `/threads` link to the chat route", async () => {
    await router.navigate({
      to: "/threads/$threadId",
      params: { threadId: "thread-a" },
      search: { panel: "diff", diff: "1" },
    });

    expect(router.state.location.pathname).toBe("/chat/thread-a");
    expect(router.state.location.search).toEqual({ panel: "diff", diff: "1" });
  });
});
