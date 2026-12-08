// FILE: KanbanOverview.tsx
// Purpose: Top kanban layer — one column per project (In Progress → Draft → Done cards);
//          clicking a project drills into its full 3-column board. v2 mode threads the
//          attention-first flatten order and the needs-review filter.
// Layer: UI component (read-only; drag & drop lives in the project board)
// Exports: KanbanOverview

import type { ProjectId } from "@fhra/contracts";
import { Button } from "~/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "~/components/ui/empty";
import { KanbanStatusIcon } from "./KanbanStatusIcon";
import { ChevronRightIcon, PlusIcon } from "~/lib/icons";
import { cn } from "~/lib/utils";
import type { KanbanViewMode } from "../../kanbanUiStore";
import { KanbanCardView, type KanbanCardPrLookup } from "./KanbanCardView";
import { NeedsReviewFilter } from "./NeedsReviewFilter";
import {
  overviewVisibleKanbanCards,
  type KanbanBoard,
  type KanbanCard,
  type KanbanProjectBoard,
} from "./kanban.logic";
import { useTranslation } from "~/i18n";

const OverviewProjectColumn = function OverviewProjectColumn({
  projectBoard,
  onOpenProject,
  onOpenCard,
  onCardContextMenu,
  onNewTask,
  prByThreadId,
  nowMs,
  viewMode,
}: {
  projectBoard: KanbanProjectBoard;
  onOpenProject: (projectId: ProjectId) => void;
  onOpenCard: (card: KanbanCard) => void;
  onCardContextMenu?: ((card: KanbanCard, event: React.MouseEvent) => void) | undefined;
  onNewTask: (projectId: ProjectId) => void;
  prByThreadId: KanbanCardPrLookup;
  nowMs?: number;
  viewMode: KanbanViewMode;
}) {
  const { t } = useTranslation();

  const { visibleCards, hiddenCount } = overviewVisibleKanbanCards(projectBoard, viewMode === "v2");

  return (
    <section className="flex w-72 shrink-0 flex-col">
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={() => onOpenProject(projectBoard.projectId)}
          className={cn(
            "group/kanban-project flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors",
            "hover:bg-[var(--color-background-elevated-secondary)] focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none",
          )}
        >
          <h2 className="min-w-0 truncate text-ui-lg font-semibold text-foreground">
            {projectBoard.projectName}
          </h2>
          <span className="text-ui leading-snug text-muted-foreground">
            {projectBoard.totalCount}
          </span>
          <ChevronRightIcon className="ml-auto size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/kanban-project:opacity-100 group-focus-visible/kanban-project:opacity-100" />
        </button>
        <Button
          size="icon-xs"
          variant="ghost"
          className="shrink-0 text-muted-foreground hover:text-foreground"
          aria-label={t("common:newTaskIn", { value0: projectBoard.projectName })}
          title={t("common:newTaskIn", { value0: projectBoard.projectName })}
          onClick={() => onNewTask(projectBoard.projectId)}
        >
          <PlusIcon className="size-3.5" />
        </Button>
      </div>
      <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-1">
        {visibleCards.map((card) => (
          <li key={card.cardId} className="list-none">
            <KanbanCardView
              card={card}
              onOpen={onOpenCard}
              prByThreadId={prByThreadId}
              {...(onCardContextMenu ? { onContextMenu: onCardContextMenu } : {})}
              {...(nowMs !== undefined ? { nowMs } : {})}
            />
          </li>
        ))}
        {visibleCards.length === 0 ? (
          <li className="list-none rounded-lg border border-dashed border-[color:var(--color-border)] px-3 py-4 text-center text-ui leading-snug text-muted-foreground">
            {t("common:columnUi_noCards")}
          </li>
        ) : null}
        {hiddenCount > 0 ? (
          <li className="list-none">
            <button
              type="button"
              onClick={() => onOpenProject(projectBoard.projectId)}
              className="w-full rounded-lg px-3 py-1.5 text-center text-ui leading-snug text-muted-foreground transition-colors hover:bg-[var(--color-background-elevated-secondary)] hover:text-foreground"
            >
              {t("chat:show")} {hiddenCount} {t("common:more2")}
            </button>
          </li>
        ) : null}
      </ul>
    </section>
  );
};

export function KanbanOverview({
  board,
  onOpenProject,
  onOpenCard,
  onCardContextMenu,
  onNewTask,
  prByThreadId,
  nowMs,
  viewMode,
}: {
  board: KanbanBoard;
  onOpenProject: (projectId: ProjectId) => void;
  onOpenCard: (card: KanbanCard) => void;
  onCardContextMenu?: ((card: KanbanCard, event: React.MouseEvent) => void) | undefined;
  onNewTask: (projectId: ProjectId) => void;
  prByThreadId: KanbanCardPrLookup;
  nowMs?: number;
  viewMode: KanbanViewMode;
}) {
  const { t } = useTranslation();

  // Every project keeps its column on the overview, even while it has no cards: the
  // column header carries that project's "new task" button, so a project's board is
  // reachable from /kanban instead of only through a /kanban/$projectId link.
  const visibleProjects = board.projects;

  if (visibleProjects.length === 0) {
    // The same empty surface the other libraries use, so a blank board reads like
    // the rest of the app instead of a bespoke line of text.
    return (
      <Empty className="h-full min-h-0 flex-1">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <KanbanStatusIcon column="draft" />
          </EmptyMedia>
          <EmptyTitle>{t("common:nothingOnTheBoardYet")}</EmptyTitle>
          <EmptyDescription>
            {t("common:draftedPromptsRunningTurnsAndCompletedChatsWillShow")}
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {viewMode === "v2" ? (
        <div className="flex shrink-0 items-center gap-2 px-4 pb-2">
          <NeedsReviewFilter />
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1 gap-4 overflow-x-auto px-4 pb-4">
        {visibleProjects.map((projectBoard) => (
          <OverviewProjectColumn
            key={projectBoard.projectId}
            projectBoard={projectBoard}
            onOpenProject={onOpenProject}
            onOpenCard={onOpenCard}
            onCardContextMenu={onCardContextMenu}
            onNewTask={onNewTask}
            prByThreadId={prByThreadId}
            {...(nowMs !== undefined ? { nowMs } : {})}
            viewMode={viewMode}
          />
        ))}
      </div>
    </div>
  );
}
