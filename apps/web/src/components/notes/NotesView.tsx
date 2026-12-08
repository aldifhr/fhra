// FILE: NotesView.tsx
// Purpose: The `/notes` route: a searchable note list beside a plain-text editor stored on
//          this device.
// Layer: Notes UI route surface
// Exports: NotesView

import { useNavigate, useSearch } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import type { ProjectId } from "@fhra/contracts";

import { useTranslation } from "~/i18n";
import { AddPlusIcon, PinFilledIcon, PinIcon, TrashCanIcon } from "~/lib/icons";
import { showUndoToast } from "~/lib/threadUndoToast";
import { cn } from "~/lib/utils";
import { filterNotes, noteDisplayTitle, type Note } from "~/notes.logic";
import { useNotesStore } from "~/notesStore";
import { LibrarySurface } from "../LibrarySurface";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { SearchInput } from "../ui/search-input";

export function NotesView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const notes = useNotesStore((state) => state.notes);
  const createNote = useNotesStore((state) => state.createNote);
  const updateNote = useNotesStore((state) => state.updateNote);
  const deleteNote = useNotesStore((state) => state.deleteNote);
  const restoreNote = useNotesStore((state) => state.restoreNote);
  const togglePinned = useNotesStore((state) => state.togglePinned);
  const [query, setQuery] = useState("");
  const [pendingDelete, setPendingDelete] = useState<Note | null>(null);
  // Notes open from the focused project and keep it in the URL, so the sidebar stays on
  // that project and the library shows only that project's notes. The open note's id rides
  // in the URL too, so the command palette can open one and the address stays shareable.
  const routeSearch = useSearch({ strict: false }) as {
    projectId?: ProjectId;
    noteId?: string;
  };
  const projectId = routeSearch.projectId ?? null;
  const selectedId = routeSearch.noteId ?? null;
  const scopedNotes = projectId ? notes.filter((note) => note.projectId === projectId) : notes;

  const filtered = useMemo(() => filterNotes(scopedNotes, query), [scopedNotes, query]);
  const selected = scopedNotes.find((note) => note.id === selectedId) ?? filtered[0] ?? null;

  // Selecting replaces the entry so browsing notes does not fill the history stack.
  const selectNote = (id: string | null) => {
    void navigate({
      to: "/notes",
      search: (previous) => ({
        ...previous,
        projectId: projectId ?? undefined,
        // An explicit `undefined` clears the open note: spreading the previous
        // search would keep the id that was just deleted.
        noteId: id ?? undefined,
      }),
      replace: true,
    });
  };

  const create = () => {
    const id = createNote(projectId ? { projectId } : undefined);
    setQuery("");
    setPendingDelete(null);
    selectNote(id);
  };

  return (
    <LibrarySurface path="/notes">
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-64 shrink-0 flex-col border-r border-[color:var(--color-border)] sm:w-72">
          <div className="flex items-center justify-between gap-2 px-4 pt-5 pb-3">
            <div className="min-w-0">
              <h1 className="truncate text-ui-lg font-semibold text-foreground">
                {t("workspace:notes_title")}
              </h1>
              <p className="text-ui-xs text-muted-foreground">
                {t("workspace:notes_noteCount", { value0: scopedNotes.length })}
              </p>
            </div>
            <Button
              variant="subtle"
              size="icon-sm"
              shape="capsule"
              aria-label={t("workspace:notes_new")}
              onClick={create}
            >
              <AddPlusIcon className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <div className="px-3 pb-3">
            <SearchInput
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
              placeholder={t("workspace:notes_searchPlaceholder")}
              aria-label={t("workspace:notes_searchPlaceholder")}
            />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            {filtered.length === 0 ? (
              <p className="px-2 py-6 text-ui-sm text-muted-foreground">
                {t("workspace:notes_empty")}
              </p>
            ) : (
              <ul className="flex flex-col gap-0.5">
                {filtered.map((note) => (
                  <li key={note.id}>
                    <button
                      type="button"
                      onClick={() => selectNote(note.id)}
                      aria-current={note.id === selected?.id ? "true" : undefined}
                      className={cn(
                        "flex w-full flex-col gap-1 rounded-lg px-2.5 py-2 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[color:var(--color-border-focus)]",
                        note.id === selected?.id
                          ? "bg-[var(--color-background-button-secondary)]"
                          : "hover:bg-[var(--color-background-button-secondary-hover)]",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {note.pinned ? (
                          <PinFilledIcon
                            className="size-3 shrink-0 text-[var(--color-text-foreground-tertiary)]"
                            aria-hidden="true"
                          />
                        ) : null}
                        <span className="truncate text-ui font-medium text-foreground">
                          {noteDisplayTitle(note, t("workspace:notes_untitled"))}
                        </span>
                      </span>
                      <span className="line-clamp-2 text-ui-xs text-muted-foreground">
                        {note.body.trim().length > 0
                          ? note.body
                          : t("workspace:notes_bodyPlaceholder")}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        <section className="flex min-h-0 min-w-0 flex-1 flex-col">
          {selected ? (
            <>
              <div className="flex items-center gap-1.5 px-6 pt-5 pb-2 sm:px-8">
                <input
                  value={selected.title}
                  onChange={(event) =>
                    updateNote(selected.id, { title: event.currentTarget.value })
                  }
                  aria-label={t("workspace:notes_titlePlaceholder")}
                  placeholder={t("workspace:notes_titlePlaceholder")}
                  className="min-w-0 flex-1 bg-transparent text-2xl font-semibold tracking-tight text-foreground outline-none placeholder:text-muted-foreground"
                />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={
                    selected.pinned ? t("workspace:notes_unpin") : t("workspace:notes_pin")
                  }
                  onClick={() => togglePinned(selected.id)}
                >
                  {selected.pinned ? (
                    <PinFilledIcon className="size-4" aria-hidden="true" />
                  ) : (
                    <PinIcon className="size-4" aria-hidden="true" />
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t("workspace:notes_delete")}
                  onClick={() => setPendingDelete(selected)}
                >
                  <TrashCanIcon className="size-4" aria-hidden="true" />
                </Button>
              </div>
              <textarea
                value={selected.body}
                onChange={(event) => updateNote(selected.id, { body: event.currentTarget.value })}
                aria-label={t("workspace:notes_bodyPlaceholder")}
                placeholder={t("workspace:notes_bodyPlaceholder")}
                className="min-h-0 flex-1 resize-none bg-transparent px-6 pb-10 text-ui leading-relaxed text-foreground outline-none placeholder:text-muted-foreground sm:px-8"
              />
            </>
          ) : (
            <Empty className="min-h-0 flex-1">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <AddPlusIcon aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>{t("workspace:notes_empty")}</EmptyTitle>
                <EmptyDescription>{t("workspace:notes_emptyDescription")}</EmptyDescription>
              </EmptyHeader>
              <Button variant="subtle" size="sm" onClick={create}>
                <AddPlusIcon className="size-3.5" aria-hidden="true" />
                {t("workspace:notes_new")}
              </Button>
            </Empty>
          )}
        </section>
      </div>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("workspace:notes_deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("workspace:notes_deleteDescription", {
                value0: pendingDelete
                  ? noteDisplayTitle(pendingDelete, t("workspace:notes_untitled"))
                  : "",
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" size="sm" />}>
              {t("common:form_cancel")}
            </AlertDialogClose>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                if (!pendingDelete) return;
                const note = pendingDelete;
                if (selected?.id === note.id) selectNote(null);
                deleteNote(note.id);
                setPendingDelete(null);
                // The delete stays reversible for the toast's short window: undo puts the
                // whole note back and reopens it.
                showUndoToast(`note-delete:${note.id}`, {
                  message: t("workspace:notes_deleted"),
                  onUndo: () => {
                    restoreNote(note);
                    selectNote(note.id);
                    return true;
                  },
                });
              }}
            >
              {t("workspace:notes_delete")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </LibrarySurface>
  );
}
