// FILE: WhiteboardBoardView.tsx
// Purpose: The `/whiteboards/$boardId` canvas: a pan/zoom dotted board with titled
//          sections, colored sticky notes, assignee chips, arrow connectors, and a
//          bottom tool dock. Board data stays on this device.
// Layer: Whiteboards UI route surface
// Exports: WhiteboardBoardView

import { useNavigate } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import type { ProjectId } from "@fhra/contracts";

import { useTranslation } from "~/i18n";
import { AddPlusIcon, MinusIcon, PlusIcon, TrashCanIcon } from "~/lib/icons";
import { CentralIcon } from "~/lib/central-icons";
import { showUndoToast } from "~/lib/threadUndoToast";
import { cn } from "~/lib/utils";
import { RouteInsetSurface } from "../RouteInsetSurface";
import { RouteSurface, RouteSurfaceHeader } from "../RouteSurface";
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
import {
  clampCardPosition,
  STICKY_COLORS,
  STICKY_MIN_HEIGHT,
  STICKY_WIDTH,
  WHITEBOARD_HEIGHT,
  WHITEBOARD_WIDTH,
  type StickyColor,
  type StickyNote,
  type Whiteboard,
  type WhiteboardConnector,
  type WhiteboardSection,
} from "~/whiteboards.logic";
import { useWhiteboardsStore } from "~/whiteboardsStore";

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 1.2;
const ARROW_MARKER_ID = "whiteboard-connector-arrow";

const STICKY_CLASS_NAMES: Record<StickyColor, string> = {
  yellow: "bg-[#f6e6a2] text-[#3b3215] border-[#e2cb74]",
  green: "bg-[#cfe8c4] text-[#22331b] border-[#a9d095]",
  blue: "bg-[#cfe2f5] text-[#1b2a3a] border-[#a3c5e5]",
  pink: "bg-[#f4d3e1] text-[#3a1b29] border-[#e3aec5]",
  orange: "bg-[#f7d3b0] text-[#3a2a17] border-[#e8b98a]",
  purple: "bg-[#ddd0f5] text-[#2a1d3a] border-[#c1ace6]",
};

const ASSIGNEE_COLORS = [
  { background: "#5f8f5a", color: "#ffffff" },
  { background: "#7a5fb0", color: "#ffffff" },
  { background: "#3f7fa8", color: "#ffffff" },
  { background: "#b06a3f", color: "#ffffff" },
  { background: "#a74f78", color: "#ffffff" },
];

type Tool = "select" | "pan" | "connector";

type View = { x: number; y: number; zoom: number };

type CardDrag = {
  pointerId: number;
  cardId: string;
  grabX: number;
  grabY: number;
  startBoard: Whiteboard;
  startX: number;
  startY: number;
  moved: boolean;
};

type PanDrag = {
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startViewX: number;
  startViewY: number;
};

function assigneeStyle(name: string): CSSProperties {
  let hash = 0;
  for (const character of name) hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  return ASSIGNEE_COLORS[hash % ASSIGNEE_COLORS.length]!;
}

function connectorPoints(
  from: StickyNote,
  to: StickyNote,
): { start: { x: number; y: number }; end: { x: number; y: number } } {
  const fromCenterY = from.y + STICKY_MIN_HEIGHT / 2;
  const toCenterY = to.y + STICKY_MIN_HEIGHT / 2;
  const forward = to.x + STICKY_WIDTH / 2 >= from.x + STICKY_WIDTH / 2;
  return {
    start: {
      x: forward ? from.x + STICKY_WIDTH : from.x,
      y: fromCenterY,
    },
    end: {
      x: forward ? to.x : to.x + STICKY_WIDTH,
      y: toCenterY,
    },
  };
}

function connectorPath(from: StickyNote, to: StickyNote): string {
  const { start, end } = connectorPoints(from, to);
  const control = Math.max(48, Math.abs(end.x - start.x) * 0.5);
  const direction = end.x >= start.x ? 1 : -1;
  return `M ${start.x} ${start.y} C ${start.x + control * direction} ${start.y}, ${end.x - control * direction} ${end.y}, ${end.x} ${end.y}`;
}

function StickyCard({
  card,
  position,
  selected,
  connectSource,
  connectMode,
  onConnect,
  onChangeText,
  onChangeColor,
  onChangeAssignee,
  onDelete,
  onSelect,
  onNudge,
  onPointerDown,
}: {
  card: StickyNote;
  position: { x: number; y: number };
  selected: boolean;
  connectSource: boolean;
  connectMode: boolean;
  onConnect: () => void;
  onChangeText: (text: string) => void;
  onChangeColor: (color: StickyColor) => void;
  onChangeAssignee: (assignee: string) => void;
  onDelete: () => void;
  onSelect: () => void;
  /** Alt+Arrow moves the focused note, so the board works without a pointer. */
  onNudge: (delta: { readonly x: number; readonly y: number }) => void;
  onPointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
}) {
  const { t } = useTranslation();
  const cardTitle = card.text.trim();
  return (
    <div
      // The card is a keyboard-focusable group: Enter/Space select it and arrows nudge it.
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      role="group"
      aria-label={cardTitle.length > 0 ? cardTitle : t("workspace:whiteboards_cardFocusLabel")}
      onKeyDown={(event) => {
        // Keys typed into the note's own fields edit text, not the board.
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter") {
          event.preventDefault();
          onSelect();
          return;
        }
        if (!event.altKey) return;
        const step = event.shiftKey ? 1 : 8;
        if (event.key === "ArrowLeft") onNudge({ x: -step, y: 0 });
        else if (event.key === "ArrowRight") onNudge({ x: step, y: 0 });
        else if (event.key === "ArrowUp") onNudge({ x: 0, y: -step });
        else if (event.key === "ArrowDown") onNudge({ x: 0, y: step });
        else return;
        event.preventDefault();
      }}
      className={cn(
        "group absolute flex flex-col overflow-hidden rounded-sm border shadow-[0_1px_2px_rgba(15,15,15,0.16)]",
        STICKY_CLASS_NAMES[card.color],
        selected && "ring-2 ring-[#3b6ea5] ring-offset-2 ring-offset-transparent",
        connectSource && "ring-2 ring-dashed ring-[#3b6ea5]",
      )}
      style={{
        left: position.x,
        top: position.y,
        width: STICKY_WIDTH,
        minHeight: STICKY_MIN_HEIGHT,
        zIndex: selected ? 20 : 10,
        touchAction: "none",
      }}
      data-sticky-card={card.id}
      onPointerDown={onPointerDown}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <div className="absolute bottom-1.5 right-1.5 z-10 flex items-center gap-0.5 rounded-md bg-black/5 px-1 py-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        {STICKY_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={color}
            aria-pressed={card.color === color}
            onClick={() => onChangeColor(color)}
            className={cn(
              "size-2 rounded-full border border-black/15 outline-none focus-visible:ring-2 focus-visible:ring-black/40",
              STICKY_CLASS_NAMES[color].split(" ")[0],
              card.color === color && "ring-1 ring-black/40",
            )}
          />
        ))}
        <span className="mx-0.5 h-3 w-px bg-black/15" aria-hidden="true" />
        <button
          type="button"
          aria-label={t("workspace:whiteboards_delete")}
          onClick={onDelete}
          className="flex size-4 items-center justify-center rounded-sm opacity-60 outline-none hover:opacity-100 focus-visible:ring-2 focus-visible:ring-black/30"
        >
          <TrashCanIcon className="size-3" aria-hidden="true" />
        </button>
      </div>
      {connectMode ? (
        <button
          type="button"
          aria-label={t("workspace:whiteboards_toolConnector")}
          onPointerDown={(event) => {
            event.stopPropagation();
            onConnect();
          }}
          className="absolute inset-0 z-30 cursor-crosshair bg-transparent outline-none"
        />
      ) : null}
      <textarea
        value={card.text}
        onChange={(event) => onChangeText(event.currentTarget.value)}
        onPointerDown={(event) => event.stopPropagation()}
        aria-label={t("workspace:whiteboards_cardPlaceholder")}
        placeholder={t("workspace:whiteboards_cardPlaceholder")}
        className="min-h-24 flex-1 resize-none bg-transparent px-3 pb-8 pt-3 text-ui leading-snug outline-none placeholder:text-black/35"
      />
      <div className="absolute bottom-1.5 left-1.5 flex items-center gap-1">
        <input
          value={card.assignee}
          onChange={(event) => onChangeAssignee(event.currentTarget.value)}
          onPointerDown={(event) => event.stopPropagation()}
          aria-label={t("workspace:whiteboards_assignee")}
          placeholder={t("workspace:whiteboards_assigneePlaceholder")}
          style={card.assignee.trim().length > 0 ? assigneeStyle(card.assignee) : undefined}
          className={cn(
            "min-w-0 rounded-full px-1.5 py-0.5 text-ui-xs outline-none",
            card.assignee.trim().length > 0
              ? "w-20 font-medium"
              : "w-20 border border-black/10 bg-white/35 text-black/70 placeholder:text-black/35 focus:bg-white/70",
          )}
        />
      </div>
    </div>
  );
}

function SectionFrame({
  section,
  onRename,
  onDelete,
}: {
  section: WhiteboardSection;
  onRename: (title: string) => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div
      className="absolute rounded-lg border border-[color:var(--color-border)]"
      style={{
        left: section.x,
        top: section.y,
        width: section.width,
        height: section.height,
        backgroundColor:
          "color-mix(in srgb, var(--color-background-elevated-primary-opaque) 62%, transparent)",
      }}
      data-section-frame={section.id}
    >
      <div className="absolute -top-7 left-1 flex max-w-[calc(100%-8px)] items-center gap-1">
        <input
          key={`${section.id}:${section.title}`}
          defaultValue={section.title}
          onBlur={(event) => onRename(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
          onPointerDown={(event) => event.stopPropagation()}
          aria-label={t("workspace:whiteboards_sectionTitle")}
          className="min-w-0 max-w-64 flex-1 rounded px-1 text-ui-sm font-medium text-muted-foreground outline-none focus:bg-[var(--color-background-button-secondary)] focus:text-foreground"
        />
        <button
          type="button"
          aria-label={t("workspace:whiteboards_deleteSection")}
          onClick={onDelete}
          onPointerDown={(event) => event.stopPropagation()}
          className="flex size-5 items-center justify-center rounded text-muted-foreground opacity-0 outline-none transition-opacity hover:bg-[var(--color-background-button-secondary)] hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-[color:var(--color-border-focus)] group-hover/frame:opacity-100"
        >
          <TrashCanIcon className="size-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex size-8 items-center justify-center rounded-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[color:var(--color-border-focus)] disabled:opacity-35",
        active
          ? "bg-[var(--color-background-button-secondary)] text-foreground"
          : "text-muted-foreground hover:bg-[var(--color-background-button-secondary-hover)] hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

export function WhiteboardBoardView({
  boardCode,
  projectId,
}: {
  boardCode: string;
  projectId?: ProjectId | undefined;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const boards = useWhiteboardsStore((state) => state.boards);
  const renameBoard = useWhiteboardsStore((state) => state.renameBoard);
  const deleteBoard = useWhiteboardsStore((state) => state.deleteBoard);
  const restoreBoard = useWhiteboardsStore((state) => state.restoreBoard);
  const replaceBoard = useWhiteboardsStore((state) => state.replaceBoard);
  const addCard = useWhiteboardsStore((state) => state.addCard);
  const updateCard = useWhiteboardsStore((state) => state.updateCard);
  const moveCard = useWhiteboardsStore((state) => state.moveCard);
  const removeCard = useWhiteboardsStore((state) => state.removeCard);
  const addSection = useWhiteboardsStore((state) => state.addSection);
  const renameSection = useWhiteboardsStore((state) => state.renameSection);
  const removeSection = useWhiteboardsStore((state) => state.removeSection);
  const moveSection = useWhiteboardsStore((state) => state.moveSection);
  const addConnector = useWhiteboardsStore((state) => state.addConnector);

  const board = useMemo(
    () => boards.find((entry) => entry.code === boardCode) ?? null,
    [boards, boardCode],
  );
  // The board's own project wins for legacy links without a projectId.
  const libraryProjectId = board?.projectId ?? projectId ?? undefined;
  const scopedBoards = libraryProjectId
    ? boards.filter((entry) => entry.projectId === libraryProjectId)
    : boards;

  const [view, setView] = useState<View>({ x: 0, y: 0, zoom: 1 });
  const [tool, setTool] = useState<Tool>("select");
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  // One polite live region for the board: a sighted user sees a note move, so a
  // keyboard user hears where it landed.
  const [announcement, setAnnouncement] = useState("");
  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [draggingCard, setDraggingCard] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);
  const [sectionDrag, setSectionDrag] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState(false);
  const viewportRef = useRef<HTMLDivElement>(null);
  const panRef = useRef<PanDrag | null>(null);
  const cardDragRef = useRef<CardDrag | null>(null);
  const sectionDragRef = useRef<{
    pointerId: number;
    sectionId: string;
    grabX: number;
    grabY: number;
    startBoard: Whiteboard;
  } | null>(null);
  const spacePressedRef = useRef(false);

  const pastRef = useRef<Whiteboard[]>([]);
  const futureRef = useRef<Whiteboard[]>([]);
  const [, bumpHistory] = useReducer((count: number) => count + 1, 0);

  useEffect(() => {
    pastRef.current = [];
    futureRef.current = [];
    setSelectedCardId(null);
    setConnectFromId(null);
    bumpHistory();
  }, [board?.id]);

  const pushHistory = useCallback(
    (snapshot: Whiteboard) => {
      pastRef.current = [...pastRef.current.slice(-49), snapshot];
      futureRef.current = [];
      bumpHistory();
    },
    [bumpHistory],
  );

  const undo = useCallback(() => {
    if (!board) return;
    const previous = pastRef.current.at(-1);
    if (!previous) return;
    pastRef.current = pastRef.current.slice(0, -1);
    futureRef.current = [...futureRef.current.slice(-49), board];
    replaceBoard(previous);
    bumpHistory();
  }, [board, bumpHistory, replaceBoard]);

  const redo = useCallback(() => {
    if (!board) return;
    const next = futureRef.current.at(-1);
    if (!next) return;
    futureRef.current = futureRef.current.slice(0, -1);
    pastRef.current = [...pastRef.current.slice(-49), board];
    replaceBoard(next);
    bumpHistory();
  }, [board, bumpHistory, replaceBoard]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number) => {
      const rect = viewportRef.current?.getBoundingClientRect();
      const left = rect?.left ?? 0;
      const top = rect?.top ?? 0;
      return {
        x: (clientX - left - view.x) / view.zoom,
        y: (clientY - top - view.y) / view.zoom,
      };
    },
    [view],
  );

  const zoomAt = useCallback((nextZoom: number, clientX?: number, clientY?: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    const px = clientX === undefined || !rect ? (rect?.width ?? 800) / 2 : clientX - rect.left;
    const py = clientY === undefined || !rect ? (rect?.height ?? 600) / 2 : clientY - rect.top;
    setView((current) => {
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, nextZoom));
      const worldX = (px - current.x) / current.zoom;
      const worldY = (py - current.y) / current.zoom;
      return { zoom, x: px - worldX * zoom, y: py - worldY * zoom };
    });
  }, []);

  useEffect(() => {
    const element = viewportRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const rect = element.getBoundingClientRect();
        const px = event.clientX - rect.left;
        const py = event.clientY - rect.top;
        setView((current) => {
          const factor = Math.exp(-event.deltaY * 0.0015);
          const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, current.zoom * factor));
          const worldX = (px - current.x) / current.zoom;
          const worldY = (py - current.y) / current.zoom;
          return { zoom, x: px - worldX * zoom, y: py - worldY * zoom };
        });
        return;
      }
      setView((current) => ({
        ...current,
        x: current.x - event.deltaX,
        y: current.y - event.deltaY,
      }));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const editing = Boolean(target?.closest("input, textarea, [contenteditable='true']"));
      if (editing) return;
      if (event.code === "Space") {
        spacePressedRef.current = true;
        event.preventDefault();
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (event.key === "Escape") {
        setConnectFromId(null);
        setSelectedCardId(null);
        setTool("select");
      }
      if (event.key.toLowerCase() === "v") {
        setTool("select");
        setConnectFromId(null);
      }
      if (event.key.toLowerCase() === "h") setTool("pan");
      if (event.key.toLowerCase() === "c") setTool("connector");
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") spacePressedRef.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [redo, undo]);

  if (!board) {
    return (
      <RouteInsetSurface>
        <RouteSurface>
          <RouteSurfaceHeader>
            <button
              type="button"
              onClick={() =>
                void navigate({ to: "/whiteboards", search: { projectId: libraryProjectId } })
              }
              className="text-ui-sm text-muted-foreground hover:text-foreground"
            >
              {t("workspace:whiteboards_title")}
            </button>
          </RouteSurfaceHeader>
          <Empty className="min-h-0 flex-1">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CentralIcon name="board" aria-hidden="true" />
              </EmptyMedia>
              <EmptyTitle>{t("workspace:whiteboards_notFound")}</EmptyTitle>
              <EmptyDescription>{t("workspace:whiteboards_notFoundDescription")}</EmptyDescription>
            </EmptyHeader>
            <Button
              variant="subtle"
              size="sm"
              onClick={() =>
                void navigate({ to: "/whiteboards", search: { projectId: libraryProjectId } })
              }
            >
              {t("workspace:whiteboards_title")}
            </Button>
          </Empty>
        </RouteSurface>
      </RouteInsetSurface>
    );
  }

  const addStickyAt = (worldX: number, worldY: number) => {
    pushHistory(board);
    const color = STICKY_COLORS[board.cards.length % STICKY_COLORS.length]!;
    const cardId = addCard(board.id, {
      x: worldX,
      y: worldY,
      color,
    });
    setSelectedCardId(cardId);
    setTool("select");
  };

  const addStickyAtCenter = () => {
    const section = board.sections[0];
    if (section) {
      const column = board.cards.length % 2;
      const row = Math.floor(board.cards.length / 2);
      addStickyAt(
        section.x + 24 + column * (STICKY_WIDTH + 40),
        section.y + 48 + row * (STICKY_MIN_HEIGHT + 16),
      );
      return;
    }
    const rect = viewportRef.current?.getBoundingClientRect();
    const world = screenToWorld(
      (rect?.left ?? 0) + (rect?.width ?? 800) / 2,
      (rect?.top ?? 0) + (rect?.height ?? 600) / 2,
    );
    addStickyAt(world.x - STICKY_WIDTH / 2, world.y - STICKY_MIN_HEIGHT / 2);
  };

  const addSectionAtCenter = () => {
    const rect = viewportRef.current?.getBoundingClientRect();
    const world = screenToWorld(
      (rect?.left ?? 0) + (rect?.width ?? 800) / 2,
      (rect?.top ?? 0) + (rect?.height ?? 600) / 2,
    );
    pushHistory(board);
    addSection(board.id, {
      x: world.x - 260,
      y: world.y - 150,
      title: t("workspace:whiteboards_newSection"),
    });
    setTool("select");
  };

  const startCardDrag = (event: ReactPointerEvent<HTMLDivElement>, card: StickyNote): void => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest("button, textarea, input")) return;
    if (tool !== "select") return;
    const world = screenToWorld(event.clientX, event.clientY);
    cardDragRef.current = {
      pointerId: event.pointerId,
      cardId: card.id,
      grabX: world.x - card.x,
      grabY: world.y - card.y,
      startBoard: board,
      startX: card.x,
      startY: card.y,
      moved: false,
    };
    setSelectedCardId(card.id);
    setDraggingCard({ id: card.id, x: card.x, y: card.y });
    event.currentTarget.setPointerCapture(event.pointerId);
    event.stopPropagation();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (panRef.current) {
      const pan = panRef.current;
      setView((current) => ({
        ...current,
        x: pan.startViewX + (event.clientX - pan.startClientX),
        y: pan.startViewY + (event.clientY - pan.startClientY),
      }));
      return;
    }
    if (cardDragRef.current) {
      const drag = cardDragRef.current;
      const world = screenToWorld(event.clientX, event.clientY);
      const position = clampCardPosition(world.x - drag.grabX, world.y - drag.grabY);
      if (position.x !== drag.startX || position.y !== drag.startY) drag.moved = true;
      setDraggingCard({ id: drag.cardId, x: position.x, y: position.y });
      return;
    }
    if (sectionDragRef.current) {
      const drag = sectionDragRef.current;
      const world = screenToWorld(event.clientX, event.clientY);
      setSectionDrag({
        id: drag.sectionId,
        x: Math.round(world.x - drag.grabX),
        y: Math.round(world.y - drag.grabY),
      });
    }
  };

  const endPointer = () => {
    if (panRef.current) panRef.current = null;
    if (cardDragRef.current) {
      const drag = cardDragRef.current;
      cardDragRef.current = null;
      if (drag.moved && draggingCard) {
        pushHistory(drag.startBoard);
        moveCard(board.id, drag.cardId, { x: draggingCard.x, y: draggingCard.y });
      }
      setDraggingCard(null);
    }
    if (sectionDragRef.current) {
      const drag = sectionDragRef.current;
      sectionDragRef.current = null;
      if (sectionDrag && sectionDrag.id === drag.sectionId) {
        pushHistory(drag.startBoard);
        moveSection(board.id, drag.sectionId, { x: sectionDrag.x, y: sectionDrag.y });
      }
      setSectionDrag(null);
    }
  };

  const onViewportPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const background =
      target === event.currentTarget ||
      (Boolean(target.closest("[data-whiteboard-world]")) &&
        !target.closest("[data-sticky-card], [data-section-frame], button, input, textarea"));
    if (event.button === 1 || tool === "pan" || spacePressedRef.current) {
      panRef.current = {
        pointerId: event.pointerId,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startViewX: view.x,
        startViewY: view.y,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    if (background && event.button === 0) {
      setSelectedCardId(null);
      setConnectFromId(null);
    }
  };

  const onSectionPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    section: WhiteboardSection,
  ) => {
    if (event.button !== 0 || tool !== "select") return;
    const target = event.target as HTMLElement;
    if (target.closest("input, button")) return;
    const world = screenToWorld(event.clientX, event.clientY);
    sectionDragRef.current = {
      pointerId: event.pointerId,
      sectionId: section.id,
      grabX: world.x - section.x,
      grabY: world.y - section.y,
      startBoard: board,
    };
    setSectionDrag({ id: section.id, x: section.x, y: section.y });
    event.currentTarget.setPointerCapture(event.pointerId);
    event.stopPropagation();
  };

  // Section drags move the frame only while dragging; the persisted model keeps the
  // section position at drag start until the pointer is released.
  const sectionPosition = (section: WhiteboardSection) =>
    sectionDrag?.id === section.id ? { x: sectionDrag.x, y: sectionDrag.y } : section;

  const cardById = useMemo(
    () => new Map(board.cards.map((card) => [card.id, card])),
    [board.cards],
  );

  const connectorElements = board.connectors
    .map((connector: WhiteboardConnector) => {
      const from = cardById.get(connector.fromCardId);
      const to = cardById.get(connector.toCardId);
      if (!from || !to) return null;
      return { connector, path: connectorPath(from, to) };
    })
    .filter((entry): entry is { connector: WhiteboardConnector; path: string } => entry !== null);

  const zoomPercent = Math.round(view.zoom * 100);

  return (
    <RouteInsetSurface>
      <RouteSurface>
        <RouteSurfaceHeader>
          <div className="flex min-w-0 items-center gap-1.5 text-ui-sm">
            <button
              type="button"
              onClick={() =>
                void navigate({ to: "/whiteboards", search: { projectId: libraryProjectId } })
              }
              className="shrink-0 rounded px-1 py-0.5 text-muted-foreground outline-none hover:bg-[var(--color-background-button-secondary-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-[color:var(--color-border-focus)]"
            >
              {t("workspace:whiteboards_title")}
            </button>
            <span className="text-muted-foreground/60" aria-hidden="true">
              /
            </span>
            <span className="min-w-0 truncate font-medium text-foreground">{board.name}</span>
            <Badge
              variant="outline"
              size="sm"
              className="ml-1 shrink-0 font-normal tracking-normal text-muted-foreground"
            >
              {board.code}
            </Badge>
          </div>
          <div className="ms-auto flex items-center gap-1">
            <select
              aria-label={t("workspace:whiteboards_boards")}
              value={board.id}
              onChange={(event) => {
                const next = scopedBoards.find((entry) => entry.id === event.currentTarget.value);
                if (next) {
                  void navigate({
                    to: "/whiteboards/$boardId",
                    params: { boardId: next.code },
                    search: { projectId: libraryProjectId },
                  });
                }
              }}
              className="h-7 max-w-36 rounded-md border border-[color:var(--color-border)] bg-transparent px-1.5 text-ui-xs text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--color-border-focus)]"
            >
              {scopedBoards.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("workspace:whiteboards_new")}
              onClick={() => {
                const id = useWhiteboardsStore
                  .getState()
                  .createBoard(libraryProjectId ? { projectId: libraryProjectId } : undefined);
                const created = useWhiteboardsStore
                  .getState()
                  .boards.find((entry) => entry.id === id);
                if (created) {
                  void navigate({
                    to: "/whiteboards/$boardId",
                    params: { boardId: created.code },
                    search: { projectId: libraryProjectId },
                  });
                }
              }}
            >
              <AddPlusIcon className="size-4" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t("workspace:whiteboards_delete")}
              onClick={() => setPendingDelete(true)}
            >
              <TrashCanIcon className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </RouteSurfaceHeader>

        <div className="relative min-h-0 flex-1 overflow-hidden">
          <div
            ref={viewportRef}
            className={cn(
              "absolute inset-0 touch-none overflow-hidden overscroll-none",
              tool === "pan" ? "cursor-grab active:cursor-grabbing" : "cursor-default",
            )}
            style={{
              backgroundColor: "var(--color-background-surface)",
              backgroundImage: "radial-gradient(var(--color-border-light) 1px, transparent 1px)",
              backgroundSize: `${24 * view.zoom}px ${24 * view.zoom}px`,
              backgroundPosition: `${view.x}px ${view.y}px`,
            }}
            onPointerDown={onViewportPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endPointer}
            onPointerCancel={endPointer}
            onDoubleClick={(event) => {
              const target = event.target as HTMLElement;
              if (
                target.closest("[data-sticky-card], [data-section-frame], button, input, textarea")
              ) {
                return;
              }
              const world = screenToWorld(event.clientX, event.clientY);
              addStickyAt(world.x - STICKY_WIDTH / 2, world.y - STICKY_MIN_HEIGHT / 2);
            }}
          >
            <div
              className="relative"
              data-whiteboard-world
              style={{
                width: WHITEBOARD_WIDTH,
                height: WHITEBOARD_HEIGHT,
                transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
                transformOrigin: "0 0",
              }}
            >
              <div className="absolute left-20 top-10 w-[560px]">
                <input
                  key={`${board.id}:${board.name}`}
                  defaultValue={board.name}
                  onBlur={(event) => renameBoard(board.id, event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                  }}
                  onPointerDown={(event) => event.stopPropagation()}
                  aria-label={t("workspace:whiteboards_boardNamePlaceholder")}
                  placeholder={t("workspace:whiteboards_boardNamePlaceholder")}
                  className="w-full bg-transparent text-2xl font-semibold tracking-tight text-foreground outline-none placeholder:text-muted-foreground"
                />
              </div>

              <svg
                className="pointer-events-none absolute left-0 top-0 overflow-visible text-[#8a8a8a]"
                width={WHITEBOARD_WIDTH}
                height={WHITEBOARD_HEIGHT}
                aria-hidden="true"
              >
                <defs>
                  <marker
                    id={ARROW_MARKER_ID}
                    markerWidth="10"
                    markerHeight="10"
                    refX="8"
                    refY="5"
                    orient="auto"
                    markerUnits="strokeWidth"
                  >
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
                  </marker>
                </defs>
                {connectorElements.map(({ connector, path }) => (
                  <path
                    key={connector.id}
                    d={path}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    markerEnd={`url(#${ARROW_MARKER_ID})`}
                  />
                ))}
              </svg>

              {board.sections.map((section) => {
                const position = sectionPosition(section);
                return (
                  <div
                    key={section.id}
                    className="group/frame"
                    onPointerDown={(event) => onSectionPointerDown(event, section)}
                  >
                    <SectionFrame
                      section={{ ...section, x: position.x, y: position.y }}
                      onRename={(title) => {
                        pushHistory(board);
                        renameSection(board.id, section.id, title);
                      }}
                      onDelete={() => {
                        pushHistory(board);
                        removeSection(board.id, section.id);
                      }}
                    />
                  </div>
                );
              })}

              {board.cards.map((card) => (
                <StickyCard
                  key={card.id}
                  card={card}
                  position={
                    draggingCard?.id === card.id
                      ? { x: draggingCard.x, y: draggingCard.y }
                      : { x: card.x, y: card.y }
                  }
                  selected={selectedCardId === card.id}
                  connectSource={connectFromId === card.id}
                  connectMode={tool === "connector"}
                  onConnect={() => {
                    if (connectFromId === null) {
                      setConnectFromId(card.id);
                    } else if (connectFromId !== card.id) {
                      pushHistory(board);
                      addConnector(board.id, connectFromId, card.id);
                      setConnectFromId(null);
                    }
                  }}
                  onSelect={() => setSelectedCardId(card.id)}
                  onNudge={(delta) => {
                    pushHistory(board);
                    moveCard(board.id, card.id, { x: card.x + delta.x, y: card.y + delta.y });
                    setAnnouncement(
                      t("workspace:whiteboards_cardMoved", {
                        value0: Math.round(card.x + delta.x),
                        value1: Math.round(card.y + delta.y),
                      }),
                    );
                  }}
                  onPointerDown={(event) => startCardDrag(event, card)}
                  onChangeText={(text) => updateCard(board.id, card.id, { text })}
                  onChangeColor={(color) => {
                    pushHistory(board);
                    updateCard(board.id, card.id, { color });
                  }}
                  onChangeAssignee={(assignee) =>
                    updateCard(board.id, card.id, { assignee: assignee.slice(0, 40) })
                  }
                  onDelete={() => {
                    pushHistory(board);
                    removeCard(board.id, card.id);
                    if (selectedCardId === card.id) setSelectedCardId(null);
                  }}
                />
              ))}
            </div>

            {board.cards.length === 0 ? (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="flex max-w-72 flex-col items-center gap-2 rounded-lg border border-dashed border-[color:var(--color-border)] bg-[var(--color-background-elevated-primary-opaque)] px-6 py-5 text-center shadow-sm">
                  <p className="text-ui font-medium text-foreground">
                    {t("workspace:whiteboards_boardEmptyTitle")}
                  </p>
                  <p className="text-ui-sm leading-relaxed text-muted-foreground">
                    {t("workspace:whiteboards_boardEmptyDescription")}
                  </p>
                </div>
              </div>
            ) : null}

            {connectFromId ? (
              <div className="pointer-events-none absolute inset-x-0 bottom-20 flex justify-center">
                <span className="rounded-full bg-[var(--color-background-elevated-primary-opaque)] px-3 py-1 text-ui-xs text-muted-foreground shadow-sm">
                  {t("workspace:whiteboards_connectHint")}
                </span>
              </div>
            ) : null}

            <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
              {announcement}
            </div>

            <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
              <div className="pointer-events-auto flex items-center gap-0.5 rounded-xl border border-[color:var(--color-border)] bg-[var(--color-background-elevated-primary-opaque)] p-1.5 shadow-[0_8px_24px_rgba(15,15,15,0.12)]">
                <ToolButton
                  label={t("workspace:whiteboards_toolSelect")}
                  active={tool === "select"}
                  onClick={() => {
                    setTool("select");
                    setConnectFromId(null);
                  }}
                >
                  <CentralIcon name="cursor-1" className="size-4" aria-hidden="true" />
                </ToolButton>
                <ToolButton
                  label={t("workspace:whiteboards_toolPan")}
                  active={tool === "pan"}
                  onClick={() => setTool("pan")}
                >
                  <CentralIcon name="hand-4-finger" className="size-4" aria-hidden="true" />
                </ToolButton>
                <ToolButton
                  label={t("workspace:whiteboards_toolSticky")}
                  onClick={addStickyAtCenter}
                >
                  <CentralIcon name="note-1" className="size-4" aria-hidden="true" />
                </ToolButton>
                <ToolButton
                  label={t("workspace:whiteboards_toolSection")}
                  onClick={addSectionAtCenter}
                >
                  <CentralIcon name="layout-window" className="size-4" aria-hidden="true" />
                </ToolButton>
                <ToolButton
                  label={t("workspace:whiteboards_toolConnector")}
                  active={tool === "connector"}
                  onClick={() => {
                    setConnectFromId(null);
                    setTool(tool === "connector" ? "select" : "connector");
                  }}
                >
                  <CentralIcon name="chain-link-3" className="size-4" aria-hidden="true" />
                </ToolButton>
                <span className="mx-1 h-5 w-px bg-[var(--color-border)]" aria-hidden="true" />
                <ToolButton
                  label={t("workspace:whiteboards_undo")}
                  disabled={pastRef.current.length === 0}
                  onClick={undo}
                >
                  <CentralIcon name="arrow-undo-up" className="size-4" aria-hidden="true" />
                </ToolButton>
                <ToolButton
                  label={t("workspace:whiteboards_redo")}
                  disabled={futureRef.current.length === 0}
                  onClick={redo}
                >
                  <CentralIcon name="arrow-redo-down" className="size-4" aria-hidden="true" />
                </ToolButton>
                <span className="mx-1 h-5 w-px bg-[var(--color-border)]" aria-hidden="true" />
                <ToolButton
                  label={t("workspace:whiteboards_zoomOut")}
                  onClick={() => zoomAt(view.zoom / ZOOM_STEP)}
                >
                  <MinusIcon className="size-4" aria-hidden="true" />
                </ToolButton>
                <button
                  type="button"
                  aria-label={t("workspace:whiteboards_zoomReset")}
                  onClick={() => zoomAt(1)}
                  className="min-w-12 rounded-lg px-1 py-1 text-center text-ui-xs tabular-nums text-muted-foreground outline-none hover:bg-[var(--color-background-button-secondary-hover)] hover:text-foreground focus-visible:ring-2 focus-visible:ring-[color:var(--color-border-focus)]"
                >
                  {zoomPercent}%
                </button>
                <ToolButton
                  label={t("workspace:whiteboards_zoomIn")}
                  onClick={() => zoomAt(view.zoom * ZOOM_STEP)}
                >
                  <PlusIcon className="size-4" aria-hidden="true" />
                </ToolButton>
              </div>
            </div>
          </div>
        </div>

        <AlertDialog
          open={pendingDelete}
          onOpenChange={(open) => {
            if (!open) setPendingDelete(false);
          }}
        >
          <AlertDialogPopup>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("workspace:whiteboards_deleteTitle")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("workspace:whiteboards_deleteDescription", { value0: board.name })}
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
                  const deleted = board;
                  deleteBoard(deleted.id);
                  setPendingDelete(false);
                  void navigate({ to: "/whiteboards", search: { projectId: libraryProjectId } });
                  // Undo puts the board back where it was; the library it lands on
                  // lists it again, so the user does not have to recreate the stickies.
                  showUndoToast(`whiteboard-delete:${deleted.id}`, {
                    message: t("workspace:whiteboards_deleted"),
                    onUndo: () => {
                      restoreBoard(deleted);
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
      </RouteSurface>
    </RouteInsetSurface>
  );
}
