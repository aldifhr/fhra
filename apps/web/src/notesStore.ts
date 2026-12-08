// FILE: notesStore.ts
// Purpose: Persists the local notes list and exposes its create, edit, pin, and delete actions.
// Layer: UI state store
// Exports: useNotesStore

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { ProjectId } from "@fhra/contracts";
import { getExecutionStorage } from "./lib/hosts/executionStorage";
import { randomUUID } from "./lib/utils";
import {
  createNote,
  deleteNote as removeNote,
  normalizeNotes,
  sortNotes,
  togglePinned as toggleNotePinned,
  updateNote as patchNote,
  type Note,
} from "./notes.logic";

interface NotesStoreState {
  notes: Note[];
  createNote: (input?: {
    readonly title?: string;
    readonly projectId?: ProjectId | null;
  }) => string;
  updateNote: (id: string, patch: { readonly title?: string; readonly body?: string }) => void;
  deleteNote: (id: string) => void;
  /** Bring a deleted note back from its whole snapshot (the delete toast's Undo). */
  restoreNote: (note: Note) => void;
  togglePinned: (id: string) => void;
}

const NOTES_STORAGE_KEY = "fhra:notes:v1";

export const useNotesStore = create<NotesStoreState>()(
  persist(
    (set) => ({
      notes: [],
      createNote: (input) => {
        const id = `note-${randomUUID()}`;
        const now = Date.now();
        set((state) => ({
          notes: sortNotes([
            createNote({
              id,
              now,
              ...(input?.title ? { title: input.title } : {}),
              ...(input?.projectId ? { projectId: input.projectId } : {}),
            }),
            ...state.notes,
          ]),
        }));
        return id;
      },
      updateNote: (id, patch) => {
        set((state) => {
          const next = patchNote(state.notes, id, patch, Date.now());
          return next === state.notes ? state : { notes: next };
        });
      },
      deleteNote: (id) => {
        set((state) => {
          const next = removeNote(state.notes, id);
          return next.length === state.notes.length ? state : { notes: next };
        });
      },
      restoreNote: (note) => {
        set((state) => {
          if (state.notes.some((entry) => entry.id === note.id)) return state;
          return { notes: sortNotes([note, ...state.notes]) };
        });
      },
      togglePinned: (id) => {
        set((state) => {
          const next = toggleNotePinned(state.notes, id, Date.now());
          return next === state.notes ? state : { notes: next };
        });
      },
    }),
    {
      name: NOTES_STORAGE_KEY,
      storage: createJSONStorage(getExecutionStorage),
      partialize: (state) => ({ notes: state.notes }),
      merge: (persistedState, currentState) => ({
        ...currentState,
        notes: normalizeNotes(
          (persistedState as Partial<Pick<NotesStoreState, "notes">> | undefined)?.notes,
        ),
      }),
    },
  ),
);
