// FILE: notesStore.test.ts
// Purpose: Verifies the local notes store CRUD actions and state reset isolation.
// Layer: UI state store test

import { beforeEach, describe, expect, it } from "vitest";
import { ProjectId } from "@fhra/contracts";

import { useNotesStore } from "./notesStore";

describe("useNotesStore", () => {
  beforeEach(() => {
    useNotesStore.setState(useNotesStore.getInitialState(), true);
  });

  it("creates, edits, pins, and deletes a note", () => {
    const id = useNotesStore.getState().createNote();
    expect(useNotesStore.getState().notes).toHaveLength(1);
    expect(useNotesStore.getState().notes[0]?.id).toBe(id);

    useNotesStore.getState().updateNote(id, { title: "Roadmap", body: "Ship it" });
    expect(useNotesStore.getState().notes[0]).toMatchObject({ title: "Roadmap", body: "Ship it" });

    useNotesStore.getState().togglePinned(id);
    expect(useNotesStore.getState().notes[0]?.pinned).toBe(true);

    useNotesStore.getState().deleteNote(id);
    expect(useNotesStore.getState().notes).toEqual([]);
  });

  it("restores a deleted note from its snapshot, once", () => {
    const id = useNotesStore.getState().createNote();
    useNotesStore.getState().updateNote(id, { title: "Keep me", body: "Restored whole" });
    const snapshot = useNotesStore.getState().notes.find((note) => note.id === id);
    expect(snapshot).toBeDefined();

    useNotesStore.getState().deleteNote(id);
    expect(useNotesStore.getState().notes).toEqual([]);

    if (snapshot) useNotesStore.getState().restoreNote(snapshot);
    expect(useNotesStore.getState().notes).toHaveLength(1);
    expect(useNotesStore.getState().notes[0]).toMatchObject({
      id,
      title: "Keep me",
      body: "Restored whole",
    });

    // A second undo for the same id must not duplicate the note.
    if (snapshot) useNotesStore.getState().restoreNote(snapshot);
    expect(useNotesStore.getState().notes).toHaveLength(1);
  });

  it("keeps a note's project scope", () => {
    const scopedId = useNotesStore
      .getState()
      .createNote({ projectId: ProjectId.makeUnsafe("project-1") });
    const unscopedId = useNotesStore.getState().createNote();
    const notes = useNotesStore.getState().notes;
    expect(notes.find((note) => note.id === scopedId)?.projectId).toBe("project-1");
    expect(notes.find((note) => note.id === unscopedId)?.projectId).toBeNull();
  });

  it("keeps the most recent note first after edits", () => {
    const first = useNotesStore.getState().createNote({ title: "First" });
    const second = useNotesStore.getState().createNote({ title: "Second" });
    expect(new Set(useNotesStore.getState().notes.map((note) => note.id))).toEqual(
      new Set([first, second]),
    );

    useNotesStore.getState().updateNote(first, { body: "edited" });
    expect(useNotesStore.getState().notes[0]?.id).toBe(first);
  });
});
