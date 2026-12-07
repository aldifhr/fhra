// FILE: WhiteboardsView.tsx
// Purpose: The `/whiteboards` index: every local board as a card. Opening a card
//          navigates to its `/whiteboards/$boardId` canvas. Boards stay on this device.
// Layer: Whiteboards UI route surface
// Exports: WhiteboardsView

import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import type { ProjectId } from "@fhra/contracts";

import { useTranslation } from "~/i18n";
import { CentralIcon } from "~/lib/central-icons";
import { AddPlusIcon, TrashCanIcon } from "~/lib/icons";
import { showUndoToast } from "~/lib/threadUndoToast";
import { cn } from "~/lib/utils";
import type { Whiteboard } from "~/whiteboards.logic";
import { useWhiteboardsStore } from "~/whiteboardsStore";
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
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";

function formatUpdatedAt(timestamp: number): string {
  if (timestamp <= 0) return "";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(timestamp);
}

export function WhiteboardsView() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const boards = useWhiteboardsStore((state) => state.boards);
  const createBoard = useWhiteboardsStore((state) => state.createBoard);
  const deleteBoard = useWhiteboardsStore((state) => state.deleteBoard);
  const restoreBoard = useWhiteboardsStore((state) => state.restoreBoard);
  const [pendingDelete, setPendingDelete] = useState<Whiteboard | null>(null);
  // Whiteboards open from the focused project and keep it in the URL, so the sidebar stays
  // on that project while the library is shown.
  const routeSearch = useSearch({ strict: false }) as { projectId?: ProjectId };
  const projectId = routeSearch.projectId ?? null;
  const scopedBoards = projectId ? boards.filter((board) => board.projectId === projectId) : boards;

  const openBoard = (board: Whiteboard) => {
    void navigate({
      to: "/whiteboards/$boardId",
      params: { boardId: board.code },
      search: { projectId: projectId ?? undefined },
    });
  };

  const createAndOpen = () => {
    const id = createBoard(projectId ? { projectId } : undefined);
    const created = useWhiteboardsStore.getState().boards.find((board) => board.id === id);
    if (created) openBoard(created);
  };

  return (
    <LibrarySurface path="/whiteboards">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-7 px-6 py-8">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-medium tracking-tight text-foreground">
                  {t("workspace:whiteboards_title")}
                </h1>
                <Badge
                  variant="outline"
                  className="rounded-full px-2 font-normal tracking-normal text-muted-foreground"
                >
                  {t("workspace:whiteboards_boardCount", { value0: scopedBoards.length })}
                </Badge>
              </div>
              <p className="mt-1.5 max-w-xl text-ui leading-relaxed text-muted-foreground">
                {t("workspace:whiteboards_subtitle")}
              </p>
            </div>
            <Button variant="secondary" size="sm" shape="capsule" onClick={createAndOpen}>
              <AddPlusIcon className="size-3.5" aria-hidden="true" />
              {t("workspace:whiteboards_new")}
            </Button>
          </header>

          {scopedBoards.length === 0 ? (
            <Empty className="min-h-64">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <AddPlusIcon aria-hidden="true" />
                </EmptyMedia>
                <EmptyTitle>{t("workspace:whiteboards_empty")}</EmptyTitle>
                <EmptyDescription>{t("workspace:whiteboards_emptyDescription")}</EmptyDescription>
              </EmptyHeader>
              <Button variant="subtle" size="sm" onClick={createAndOpen}>
                <AddPlusIcon className="size-3.5" aria-hidden="true" />
                {t("workspace:whiteboards_new")}
              </Button>
            </Empty>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {scopedBoards.map((board) => (
                <li key={board.id} className="min-w-0">
                  <div className="group relative">
                    <button
                      type="button"
                      onClick={() => openBoard(board)}
                      className={cn(
                        "flex w-full flex-col gap-4 rounded-lg border border-[color:var(--color-border)] p-4 text-left outline-none transition-colors hover:border-[color:var(--color-border-focus)] focus-visible:ring-2 focus-visible:ring-[color:var(--color-border-focus)]",
                      )}
                    >
                      <span className="flex items-start justify-between gap-2">
                        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[var(--color-background-button-secondary)] text-muted-foreground">
                          <CentralIcon name="board" className="size-4" aria-hidden="true" />
                        </span>
                        <Badge
                          variant="outline"
                          size="sm"
                          className="font-normal tracking-normal text-muted-foreground"
                        >
                          {board.code}
                        </Badge>
                      </span>
                      <span className="flex min-w-0 flex-col gap-1">
                        <span
                          title={board.name}
                          className="truncate text-ui font-medium text-foreground"
                        >
                          {board.name}
                        </span>
                        <span className="text-ui-xs text-muted-foreground">
                          {t("workspace:whiteboards_cardCount", { value0: board.cards.length })}
                          {" · "}
                          {t("workspace:whiteboards_sectionCount", {
                            value0: board.sections.length,
                          })}
                        </span>
                      </span>
                      <span className="text-ui-xs text-muted-foreground">
                        {formatUpdatedAt(board.updatedAt)}
                      </span>
                    </button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={t("workspace:whiteboards_delete")}
                      className="absolute right-3 top-3 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
                      onClick={() => setPendingDelete(board)}
                    >
                      <TrashCanIcon className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
      >
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("workspace:whiteboards_deleteTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("workspace:whiteboards_deleteDescription", {
                value0: pendingDelete?.name ?? "",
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
                const board = pendingDelete;
                deleteBoard(board.id);
                setPendingDelete(null);
                // The delete stays reversible for the toast's short window: undo puts the
                // whole board back, sticky notes and connectors included.
                showUndoToast(`whiteboard-delete:${board.id}`, {
                  message: t("workspace:whiteboards_deleted"),
                  onUndo: () => {
                    restoreBoard(board);
                    return true;
                  },
                });
              }}
            >
              {t("workspace:whiteboards_delete")}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </LibrarySurface>
  );
}
