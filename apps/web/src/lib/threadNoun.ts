// FILE: threadNoun.ts
// Purpose: Name a conversation the way its row does: a chat with no project, a thread inside one.
// Layer: Web UI helper
// Exports: ThreadNoun, threadNounForProject, threadNounForThreadId, threadNounLabel

import { type ThreadId } from "@fhra/contracts";

import { useStore } from "../store";
import { useWorkspacePathsStore } from "../workspacePathsStore";
import { isHomeChatContainerProject } from "./chatProjects";
import type { ServerWorkspacePaths } from "./serverWorkspacePaths";
import { t } from "~/i18n";
import type { Project } from "../types";

export type ThreadNoun = "chat" | "thread";

/**
 * A chat lives in the hidden home-chat container project; every other conversation
 * (project, hub, group) is a thread.
 */
export function threadNounForProject(
  project: Pick<Project, "cwd" | "kind" | "name" | "remoteName"> | null | undefined,
  paths: ServerWorkspacePaths,
): ThreadNoun {
  return isHomeChatContainerProject(project, paths) ? "chat" : "thread";
}

/** The noun of a thread (or its draft) the store already knows; unknown rows read as threads. */
export function threadNounForThreadId(threadId: ThreadId | null | undefined): ThreadNoun {
  if (!threadId) {
    return "thread";
  }
  const state = useStore.getState();
  const projectId = state.threadShellById?.[threadId]?.projectId ?? null;
  if (!projectId) {
    return "thread";
  }
  const project = state.projects.find((candidate) => candidate.id === projectId) ?? null;
  if (!project) {
    return "thread";
  }
  return threadNounForProject(project, useWorkspacePathsStore.getState());
}

/** The noun as it reads inside a sentence ("chat", "thread"). */
export function threadNounLabel(noun: ThreadNoun): string {
  return noun === "chat" ? t("common:chat") : t("common:thread");
}
