// FILE: ComposerQueuedHeader.tsx
// Purpose: Queued follow-up rows shown as a panel that merges into the top of the
// composer input (each with Steer / Delete / Edit actions, and a grip that drags or
// keys the row into another slot so the waiting order can be arranged), led by a
// "Queue paused" notice with Resume / Edit when a stop, failure, or usage limit holds
// the queue. Rounded only on top with
// a flat, borderless bottom that fuses flush onto the composer; spans the full composer
// width while the composer below keeps its own full rounding.
// Layer: Chat composer UI
// Exports: ComposerQueuedHeader

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useMemo, useState } from "react";
import type { QueuedComposerTurn } from "../../composerDraftStore";
import type { QueuedComposerPause, QueuedComposerPauseReason } from "~/lib/queuedComposerPause";
import { DragHandleIcon, PauseIcon, SteerIcon } from "~/lib/icons";
import { cn } from "~/lib/utils";
import { FOCUS_RING_CLASS_NAME } from "~/touchTargetStyles";
import ChatMarkdown from "../ChatMarkdown";
import {
  ComposerStackedPanelRow,
  ComposerStackedPanelRowMain,
} from "./ComposerStackedPanelContent";
import {
  COMPOSER_STACKED_PANEL_DIVIDER_CLASS_NAME,
  ComposerStackedPanel,
} from "./ComposerStackedPanel";
import {
  COMPOSER_STACKED_PANEL_ICON_CLASS_NAME,
  COMPOSER_STACKED_PANEL_PREVIEW_MARKDOWN_CLASS_NAME,
} from "./composerStackedPanelStyles";
import { COMPOSER_INLINE_ACTION_PILL_CLASS_NAME } from "./composerPickerStyles";
import { QueuedComposerActions } from "./QueuedComposerActions";
import { useTranslation } from "~/i18n";

const PAUSE_DETAIL_BY_REASON: Record<QueuedComposerPauseReason, string> = {
  stopped: "Paused after you stopped the turn",
  error: "Paused after an error",
  "usage-limit": "Paused: usage limit",
};

const PAUSE_ACTION_CLASS_NAME = cn(COMPOSER_INLINE_ACTION_PILL_CLASS_NAME, "text-ui-sm");

function QueuedComposerPausedNotice({
  pause,
  onResume,
  onEdit,
  resumeDisabled,
}: {
  resumeDisabled?: boolean | undefined;
  pause: QueuedComposerPause;
  onResume: () => void;
  onEdit: () => void;
}) {
  const { t } = useTranslation();

  return (
    <ComposerStackedPanelRow
      role="status"
      data-testid="queued-follow-up-paused-notice"
      // A user stop is expected and stays neutral; failures and limits get the warning tint.
      className={pause.reason === "stopped" ? undefined : "bg-warning/8"}
    >
      <ComposerStackedPanelRowMain>
        <PauseIcon
          aria-hidden
          className={
            pause.reason === "stopped"
              ? COMPOSER_STACKED_PANEL_ICON_CLASS_NAME
              : "size-3.5 shrink-0 text-warning"
          }
        />
        <span className="min-w-0 truncate text-ui-sm text-muted-foreground">
          <span className="font-medium text-foreground">{t("chat:queuePaused")}</span>
          <span aria-hidden> · </span>
          {PAUSE_DETAIL_BY_REASON[pause.reason]}
        </span>
      </ComposerStackedPanelRowMain>
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          className={PAUSE_ACTION_CLASS_NAME}
          onClick={onResume}
          disabled={resumeDisabled}
        >
          {t("chat:detail_resume")}
        </button>
        <button type="button" className={PAUSE_ACTION_CLASS_NAME} onClick={onEdit}>
          {t("git:profile_edit")}
        </button>
      </div>
    </ComposerStackedPanelRow>
  );
}

function firstNonEmptyLine(value: string): string {
  return (
    value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line.length > 0)
      ?.trim() ?? ""
  );
}

// Queue previews use the shared markdown renderer for inline chips/emphasis, but
// must stay a single composer row even when the queued prompt is a heading, list,
// or fenced code block.
export function compactQueuedComposerPreviewMarkdown(value: string): string {
  const firstLine = firstNonEmptyLine(value);
  if (firstLine.length === 0) {
    return "Queued follow-up";
  }
  if (/^(?:`{3,}|~{3,})/.test(firstLine)) {
    return "Code block";
  }
  const normalized = firstLine
    .replace(/^#{1,6}\s+/, "")
    .replace(/^>\s?/, "")
    .replace(/^- \[[ xX]\]\s+/, "")
    .replace(/^[-*+]\s+/, "")
    .replace(/^\d+[.)]\s+/, "")
    .trim();
  return normalized.length > 0 ? normalized : "Queued follow-up";
}

/** Grip that starts a row drag (pointer) or picks the row up (Space/Enter). */
const QUEUED_ROW_GRAB_HANDLE_CLASS_NAME = cn(
  "flex size-4 shrink-0 cursor-grab touch-none items-center justify-center rounded text-[var(--color-text-foreground-tertiary)] transition-colors hover:text-foreground active:cursor-grabbing",
  FOCUS_RING_CLASS_NAME,
);

interface QueuedComposerRowProps {
  queuedTurn: QueuedComposerTurn;
  /** A row (or the paused notice) sits above, so this row draws the divider. */
  divided: boolean;
  onSteer: (queuedTurn: QueuedComposerTurn) => void;
  onRemove: (queuedTurnId: string) => void;
  onEdit: (queuedTurn: QueuedComposerTurn) => void;
  steerDisabled?: boolean | undefined;
  /** Workspace root used to resolve local file links/mentions inside the parsed preview. */
  cwd?: string | undefined;
}

function SortableQueuedComposerRow({
  queuedTurn,
  divided,
  onSteer,
  onRemove,
  onEdit,
  steerDisabled,
  cwd,
}: QueuedComposerRowProps) {
  const { t } = useTranslation();
  const {
    attributes,
    listeners,
    setActivatorNodeRef,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: queuedTurn.id });

  return (
    <div
      ref={setNodeRef}
      // Translate only: rows keep their heights, so a drag never reflows the
      // composer or the panel it is fused to.
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn("relative", isDragging && "z-10")}
    >
      <ComposerStackedPanelRow
        compact
        data-testid="queued-follow-up-row"
        data-dragging={isDragging ? "true" : undefined}
        className={cn(
          divided && COMPOSER_STACKED_PANEL_DIVIDER_CLASS_NAME,
          isDragging && "bg-[var(--color-background-elevated-primary-opaque)] shadow-sm",
        )}
      >
        <ComposerStackedPanelRowMain>
          <button
            type="button"
            ref={setActivatorNodeRef}
            className={QUEUED_ROW_GRAB_HANDLE_CLASS_NAME}
            aria-label={t("chat:queuedActions_reorder")}
            {...attributes}
            {...listeners}
          >
            <DragHandleIcon className="size-3.5" aria-hidden />
          </button>
          <SteerIcon className={COMPOSER_STACKED_PANEL_ICON_CLASS_NAME} />
          <ChatMarkdown
            text={compactQueuedComposerPreviewMarkdown(queuedTurn.previewText)}
            cwd={cwd}
            isStreaming={false}
            className={COMPOSER_STACKED_PANEL_PREVIEW_MARKDOWN_CLASS_NAME}
          />
        </ComposerStackedPanelRowMain>
        <QueuedComposerActions
          queuedTurn={queuedTurn}
          onSteer={onSteer}
          steerDisabled={steerDisabled}
          onRemove={onRemove}
          onEdit={onEdit}
        />
      </ComposerStackedPanelRow>
    </div>
  );
}

function QueuedComposerRows({
  queuedTurns,
  dividedFromTop,
  onMove,
  onSteer,
  onRemove,
  onEdit,
  steerDisabled,
  cwd,
}: {
  queuedTurns: QueuedComposerTurn[];
  /** The paused notice above the list already draws a divider before the first row. */
  dividedFromTop: boolean;
  onMove: (queuedTurnId: string, overQueuedTurnId: string) => void;
  onSteer: (queuedTurn: QueuedComposerTurn) => void;
  onRemove: (queuedTurnId: string) => void;
  onEdit: (queuedTurn: QueuedComposerTurn) => void;
  steerDisabled?: boolean | undefined;
  cwd?: string | undefined;
}) {
  const { t } = useTranslation();
  // One polite live region: a sighted reader sees the row land, a screen-reader
  // user hears which slot it took.
  const [announcement, setAnnouncement] = useState("");
  const sensors = useSensors(
    // Pointer drags start past a small distance so a row action click (Steer,
    // Delete, the menu) never turns into a reorder.
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    // Space picks a row up, the arrow keys move it, Space drops it: the queue can
    // be reordered without a pointer.
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const queuedTurnIds = useMemo(
    () => queuedTurns.map((queuedTurn) => queuedTurn.id),
    [queuedTurns],
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) {
      return;
    }
    onMove(String(active.id), String(over.id));
    const targetIndex = queuedTurnIds.indexOf(String(over.id));
    setAnnouncement(
      t("chat:queuedActions_movedToPosition", {
        value0: targetIndex + 1,
        value1: queuedTurnIds.length,
      }),
    );
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[restrictToVerticalAxis]}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={queuedTurnIds} strategy={verticalListSortingStrategy}>
        {queuedTurns.map((queuedTurn, queuedTurnIndex) => (
          <SortableQueuedComposerRow
            key={queuedTurn.id}
            queuedTurn={queuedTurn}
            divided={dividedFromTop || queuedTurnIndex > 0}
            onSteer={onSteer}
            steerDisabled={steerDisabled}
            onRemove={onRemove}
            onEdit={onEdit}
            cwd={cwd}
          />
        ))}
      </SortableContext>
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>
    </DndContext>
  );
}

interface ComposerQueuedHeaderProps {
  queuedTurns: QueuedComposerTurn[];
  onSteer: (queuedTurn: QueuedComposerTurn) => void;
  onRemove: (queuedTurnId: string) => void;
  onEdit: (queuedTurn: QueuedComposerTurn) => void;
  /** Moves a waiting follow-up into another follow-up's slot. */
  onMove: (queuedTurnId: string, overQueuedTurnId: string) => void;
  /** Set while a stop, failure, or usage limit holds the queue. */
  pause?: QueuedComposerPause | null;
  onResume?: () => void;
  /** The computer owns this wait; queue Resume must not bypass its reset deadline. */
  resumeDisabled?: boolean | undefined;
  /** Takes the next queued message back into the composer. */
  onEditPaused?: () => void;
  /** Workspace root used to resolve local file links/mentions inside the parsed preview. */
  cwd?: string | undefined;
}

export const ComposerQueuedHeader = function ComposerQueuedHeader({
  queuedTurns,
  onSteer,
  onRemove,
  onEdit,
  onMove,
  pause,
  onResume,
  onEditPaused,
  resumeDisabled,
  cwd,
}: ComposerQueuedHeaderProps) {
  if (queuedTurns.length === 0) {
    return null;
  }

  return (
    <ComposerStackedPanel className="flex flex-col">
      {pause && onResume && onEditPaused ? (
        <QueuedComposerPausedNotice
          pause={pause}
          onResume={onResume}
          onEdit={onEditPaused}
          resumeDisabled={resumeDisabled}
        />
      ) : null}
      <QueuedComposerRows
        queuedTurns={queuedTurns}
        dividedFromTop={pause != null}
        onMove={onMove}
        onSteer={onSteer}
        onRemove={onRemove}
        onEdit={onEdit}
        steerDisabled={resumeDisabled}
        cwd={cwd}
      />
    </ComposerStackedPanel>
  );
};
