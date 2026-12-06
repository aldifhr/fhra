// FILE: threadRoutes.ts
// Purpose: Every chat lives on `/chat/:chatId`; a chat opened from its project's own page
//          keeps that project in the URL as `/project/:projectId/thread/:threadId`. The old
//          `/threads/:threadId` only forwards to `/chat/:chatId`.
// Layer: Web routing helper
// Exports: chat pathname and navigation target, and their project-scoped pair

import { type ProjectId, type ProjectKind, type ThreadId } from "@fhra/contracts";

export function threadRoutePathname(threadId: ThreadId): string {
  return `/chat/${threadId}`;
}

export function threadRouteTarget(threadId: ThreadId) {
  return { to: "/chat/$chatId", params: { chatId: threadId } } as const;
}

/**
 * The project page a chat belongs under: an ordinary project has one, while a Home chat
 * and the Hub container keep their plain `/chat` address.
 */
export function projectPageIdForChat(
  project: { readonly id: ProjectId; readonly kind: ProjectKind } | null | undefined,
): ProjectId | null {
  return project?.kind === "project" ? project.id : null;
}

/** The thread's path under its project's page, which the project page and its rows open. */
export function projectThreadRoutePathname(projectId: ProjectId, threadId: ThreadId): string {
  return `/project/${projectId}/thread/${threadId}`;
}

export function projectThreadRouteTarget(projectId: ProjectId, threadId: ThreadId) {
  return {
    to: "/project/$projectId/thread/$threadId",
    params: { projectId, threadId },
  } as const;
}
