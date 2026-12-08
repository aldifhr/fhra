// FILE: _chat.notes.tsx
// Purpose: Render the local notes library as its own route surface (`/notes`).
// Layer: Route
// Exports: Route

import { ProjectId } from "@fhra/contracts";
import { createFileRoute } from "@tanstack/react-router";

import { NotesView } from "~/components/notes/NotesView";

export const Route = createFileRoute("/_chat/notes")({
  // Notes belong to a project: the focused project's id stays in the URL. An open
  // note keeps its id there too, so the command palette and a shared address can
  // point at one note.
  validateSearch: (
    raw: Record<string, unknown>,
  ): { projectId?: ProjectId | undefined; noteId?: string | undefined } => {
    const projectId =
      typeof raw.projectId === "string" && raw.projectId.length > 0
        ? ProjectId.makeUnsafe(raw.projectId)
        : null;
    const noteId =
      typeof raw.noteId === "string" && raw.noteId.trim().length > 0 ? raw.noteId.trim() : null;
    return {
      ...(projectId === null ? {} : { projectId }),
      ...(noteId === null ? {} : { noteId }),
    };
  },
  component: NotesView,
});
