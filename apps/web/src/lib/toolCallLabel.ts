// FILE: toolCallLabel.ts
// Purpose: Normalizes generic tool-call titles and humanizes command executions for timeline rows.
// Layer: UI utility
// Exports: deriveReadableToolTitle, deriveReadableCommandDisplay, deriveFriendlyCommandTarget, command icon classifiers, deriveInlineCommandCall, deriveLiteralCommand, deriveCommandReadTargets, normalizeCompactToolLabel, isGenericToolTitle, extractWebFetchUrl
// Depends on: @fhra/contracts tool lifecycle item types

import type { ToolLifecycleItemType } from "@fhra/contracts";
import { t } from "~/i18n";
import { BROWSER_TOOL_TITLES } from "@fhra/shared/browserAutomationPresentation";
import {
  COMPUTER_TOOL_TITLE_KEYS,
  computerToolName,
  type ComputerToolName,
} from "./computerToolPresentation";
import { basenameOfPath } from "../file-icons";
import { extractToolArgumentField } from "./toolArgumentSummary";

export function normalizeCompactToolLabel(value: string): string {
  return value
    .trimEnd()
    .replace(/\s(?:complete|completed|done|finished|success|succeeded|started|running)$/i, "")
    .trim();
}

// Canonical form for comparing tool display strings (heading vs preview vs
// label): ignores case, whitespace runs, and trailing status words so dedup
// decisions behave identically in the work-log builder and the timeline rows.
export function normalizeToolTextForComparison(value: string | undefined): string {
  return normalizeCompactToolLabel(value ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// Web-fetch tool calls (e.g. Claude's `WebFetch`) arrive as generic dynamic tool
// calls whose detail is the raw `ToolName: {json}` argument summary. Recognizing
// them lets the timeline surface the target site (favicon + URL) instead of the
// raw JSON arguments.
const WEB_FETCH_TOOL_NAMES = new Set(["webfetch", "fetch", "urlfetch", "fetchurl", "httpfetch"]);

function isWebFetchToolName(toolName: string | null | undefined): boolean {
  if (!toolName) {
    return false;
  }
  const normalized = toolName.toLowerCase().replace(/[^a-z]/g, "");
  if (WEB_FETCH_TOOL_NAMES.has(normalized)) {
    return true;
  }
  return (
    normalized.includes("fetch") &&
    (normalized.includes("web") || normalized.includes("url") || normalized.includes("http"))
  );
}

// Pulls the first http(s) URL out of a web-fetch tool call's argument summary.
// Prefers the JSON `url`/`uri` field (the actual shape) and falls back to a bare
// URL token so a slightly different summary still resolves. Returns null for
// non-fetch tools or when no usable URL is present, so callers fall back to the
// generic tool-call rendering.
export function extractWebFetchUrl(input: {
  readonly toolName?: string | null | undefined;
  readonly detail?: string | null | undefined;
}): string | null {
  if (!isWebFetchToolName(input.toolName)) {
    return null;
  }
  const detail = input.detail;
  if (!detail) {
    return null;
  }
  const candidate =
    extractToolArgumentField(detail, ["url", "uri"]) ??
    /https?:\/\/[^\s"'<>)\]}]+/i.exec(detail)?.[0]?.replace(/[.,;:!?]+$/, "");
  if (candidate && /^https?:\/\//i.test(candidate)) {
    return candidate;
  }
  return null;
}

// Turns internal MCP identifiers into readable inline labels for timeline rows.
function humanizeMcpToolIdentifier(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed.startsWith("mcp__")) {
    return null;
  }

  const [, server, tool, ...rest] = trimmed.split("__");
  const normalizedServer = humanizeMcpToken(server);
  const normalizedTool = [tool, ...rest]
    .map((part) => humanizeMcpToken(part))
    .filter((part) => part.length > 0)
    .join(" ");

  if (!normalizedServer || !normalizedTool) {
    return null;
  }
  return `${normalizedServer}: ${normalizedTool}`;
}

function humanizeMcpServerTool(server: string, tool: string): string | null {
  const normalizedServer = humanizeMcpToken(server);
  const normalizedTool = humanizeMcpToken(tool);
  if (!normalizedServer || !normalizedTool) {
    return null;
  }
  return `${normalizedServer}: ${normalizedTool}`;
}

export interface ReadableToolTitleInput {
  readonly title?: string | null;
  readonly fallbackLabel: string;
  readonly itemType?: ToolLifecycleItemType | undefined;
  readonly requestKind?:
    | "command"
    | "file-read"
    | "file-change"
    | "permissions"
    | "tool"
    | undefined;
  readonly command?: string | null;
  readonly payload?: Record<string, unknown> | null;
  readonly isRunning?: boolean;
}

interface FhraMcpToolSourcePresentation {
  readonly running: string;
  readonly completed: string;
  readonly failed: string;
}

type FhraMcpToolPresentation = Readonly<Record<FhraMcpToolStatus, string>>;

// Historical messages still contain retired tools; presentation does not expose them to agents.
const BROWSER_HISTORY_TITLES = {
  ...BROWSER_TOOL_TITLES,
  browser_snapshot: "Snapshot browser page",
  browser_webmcp_tools: "Discover page WebMCP tools",
  browser_webmcp_call: "Call page WebMCP tool",
  browser_click: "Click browser target",
  browser_hover: "Hover browser target",
  browser_drag: "Drag between browser targets",
  browser_type: "Type into browser target",
  browser_select: "Select browser options",
  browser_press: "Press browser keys",
  browser_scroll: "Scroll browser page",
  browser_wait: "Wait for browser condition",
  browser_evaluate: "Evaluate browser expression",
} as const;
type BrowserHistoryToolName = keyof typeof BROWSER_HISTORY_TITLES;
type FhraBrowserToolName = `fhra_${BrowserHistoryToolName}`;
const BROWSER_HISTORY_TOOL_NAMES = Object.keys(BROWSER_HISTORY_TITLES) as BrowserHistoryToolName[];
const BROWSER_TOOL_NAME_SET = new Set<string>(BROWSER_HISTORY_TOOL_NAMES);

const FHRA_BROWSER_TOOL_PRESENTATIONS = Object.fromEntries(
  BROWSER_HISTORY_TOOL_NAMES.map((toolName) => {
    const title = BROWSER_HISTORY_TITLES[toolName];
    return [`fhra_${toolName}`, { running: title, completed: title, failed: title }];
  }),
) as Record<FhraBrowserToolName, FhraMcpToolSourcePresentation>;

/**
 * The desktop tools, spoken. Every browser tool had a curated presentation and
 * every computer tool had none, so the most consequential rows in the
 * transcript — an agent moving a pointer on the user's own machine — fell
 * through to the invented "Fhra is handling computer click" fallback.
 *
 * The wording deliberately keeps the machine in the sentence ("this computer's
 * desktop") rather than saying "the desktop", because on the backends that
 * matter it is the user's own.
 */
const FHRA_COMPUTER_TOOL_PRESENTATIONS = {
  fhra_computer_screenshot: presentComputerTool("taking a screenshot", "took a screenshot"),
  fhra_computer_get_state: presentComputerTool("reading the screen", "read the screen"),
  fhra_computer_get_screen_size: presentComputerTool("measuring the screen", "measured the screen"),
  fhra_computer_list_windows: presentComputerTool("listing windows", "listed the windows"),
  fhra_computer_list_apps: presentComputerTool("listing apps", "listed the apps"),
  fhra_computer_verify_state: presentComputerTool(
    "checking desktop state",
    "checked desktop state",
  ),
  fhra_computer_zoom: presentComputerTool("zooming into a window", "zoomed into a window"),
  fhra_computer_get_accessibility_tree: presentComputerTool(
    "listing apps and windows",
    "listed apps and windows",
  ),
  fhra_computer_get_cursor_position: presentComputerTool(
    "reading the cursor position",
    "read the cursor position",
  ),
  fhra_computer_help: presentComputerTool(
    "reading the Computer playbook",
    "read the Computer playbook",
  ),
  fhra_computer_click: presentComputerTool("clicking the desktop", "clicked the desktop"),
  fhra_computer_move_cursor: presentComputerTool("moving the cursor", "moved the cursor"),
  fhra_computer_drag: presentComputerTool("dragging on the desktop", "dragged on the desktop"),
  fhra_computer_scroll: presentComputerTool("scrolling the desktop", "scrolled the desktop"),
  fhra_computer_type_text: presentComputerTool("typing on the desktop", "typed on the desktop"),
  fhra_computer_press_key: presentComputerTool("pressing a key", "pressed a key"),
  fhra_computer_set_value: presentComputerTool("setting a field", "set a field"),
  fhra_computer_select_text: presentComputerTool("selecting text", "selected text"),
  fhra_computer_perform_action: presentComputerTool("activating a control", "activated a control"),
  fhra_computer_launch_app: presentComputerTool("opening an app", "opened an app"),
  fhra_computer_activate_window: presentComputerTool("activating a window", "activated a window"),
  fhra_computer_set_window_frame: presentComputerTool(
    "moving or resizing a window",
    "moved or resized a window",
  ),
  fhra_computer_invoke_menu: presentComputerTool("invoking a menu item", "invoked a menu item"),
  fhra_computer_kill_app: presentComputerTool("force-quitting an app", "force-quit an app"),
  fhra_computer_set_window_minimized: presentComputerTool(
    "changing a window's visibility",
    "changed a window's visibility",
  ),
  fhra_computer_set_app_visibility: presentComputerTool(
    "changing an app's visibility",
    "changed an app's visibility",
  ),
  fhra_computer_wait: presentComputerTool("waiting for the desktop", "waited for the desktop"),
  fhra_computer_read_clipboard: presentComputerTool("reading the clipboard", "read the clipboard"),
  fhra_computer_write_clipboard: presentComputerTool(
    "writing to the clipboard",
    "wrote to the clipboard",
  ),
  fhra_computer_paste: presentComputerTool("pasting text", "pasted text"),
  fhra_computer_run: presentComputerTool("running a desktop sequence", "ran a desktop sequence"),
  fhra_computer_inspect: presentComputerTool("inspecting the computer", "inspected the computer"),
  fhra_computer_spaces: presentComputerTool(
    "inspecting desktop Spaces",
    "inspected desktop Spaces",
  ),
  fhra_computer_browser_state: presentComputerTool(
    "reading the browser page",
    "read the browser page",
  ),
  fhra_computer_browser_prepare: presentComputerTool("preparing a browser", "prepared a browser"),
  fhra_computer_browser_navigate: presentComputerTool(
    "opening a browser page",
    "opened a browser page",
  ),
  fhra_computer_browser_click: presentComputerTool(
    "clicking in the browser",
    "clicked in the browser",
  ),
  fhra_computer_browser_type: presentComputerTool(
    "typing in a browser field",
    "typed in a browser field",
  ),
  fhra_computer_browser_dialog: presentComputerTool(
    "handling a browser dialog",
    "handled a browser dialog",
  ),
  fhra_computer_browser_upload: presentComputerTool(
    "attaching files in the browser",
    "attached files in the browser",
  ),
  fhra_computer_browser_download: presentComputerTool("downloading a file", "downloaded a file"),
  fhra_computer_browser_pointer: presentComputerTool(
    "using the pointer in the browser",
    "used the pointer in the browser",
  ),
  fhra_computer_browser_press: presentComputerTool(
    "pressing Enter in the browser",
    "pressed Enter in the browser",
  ),
} as const satisfies Record<`fhra_${ComputerToolName}`, FhraMcpToolSourcePresentation>;

function presentComputerTool(present: string, past: string): FhraMcpToolSourcePresentation {
  return {
    running: `Fhra is ${present}`,
    completed: `Fhra ${past}`,
    failed: `Fhra couldn't finish ${present}`,
  };
}

const FHRA_MCP_TOOL_PRESENTATIONS = {
  fhra_context: {
    running: "Fhra is checking its context",
    completed: "Fhra checked its context",
    failed: "Fhra couldn't check its context",
  },
  fhra_capabilities: {
    running: "Fhra is checking available agents",
    completed: "Fhra checked available agents",
    failed: "Fhra couldn't check available agents",
  },
  fhra_overview: {
    running: "Fhra is gathering an overview",
    completed: "Fhra gathered an overview",
    failed: "Fhra couldn't gather an overview",
  },
  fhra_list_allowed_projects: {
    running: "Fhra is listing allowed projects",
    completed: "Fhra listed allowed projects",
    failed: "Fhra couldn't list allowed projects",
  },
  fhra_create_task: {
    running: "Fhra is creating a task",
    completed: "Fhra created a task",
    failed: "Fhra couldn't create a task",
  },
  fhra_wait_for_task: {
    running: "Fhra is waiting for a task",
    completed: "Fhra finished waiting for a task",
    failed: "Fhra couldn't wait for a task",
  },
  fhra_read_task: {
    running: "Fhra is reading a task",
    completed: "Fhra read a task",
    failed: "Fhra couldn't read a task",
  },
  fhra_list_projects: {
    running: "Fhra is listing projects",
    completed: "Fhra listed projects",
    failed: "Fhra couldn't list projects",
  },
  fhra_list_threads: {
    running: "Fhra is listing threads",
    completed: "Fhra listed threads",
    failed: "Fhra couldn't list threads",
  },
  fhra_read_thread: {
    running: "Fhra is reading a thread",
    completed: "Fhra read a thread",
    failed: "Fhra couldn't read a thread",
  },
  fhra_read_thread_activity: {
    running: "Fhra is reading thread activity",
    completed: "Fhra read thread activity",
    failed: "Fhra couldn't read thread activity",
  },
  fhra_read_thread_events: {
    running: "Fhra is reading thread events",
    completed: "Fhra read thread events",
    failed: "Fhra couldn't read thread events",
  },
  fhra_read_thread_runtime_events: {
    running: "Fhra is reading thread runtime events",
    completed: "Fhra read thread runtime events",
    failed: "Fhra couldn't read thread runtime events",
  },
  fhra_diagnose_thread: {
    running: "Fhra is diagnosing a thread",
    completed: "Fhra diagnosed a thread",
    failed: "Fhra couldn't diagnose a thread",
  },
  fhra_create_thread: {
    running: "Fhra is creating a thread",
    completed: "Fhra created a thread",
    failed: "Fhra couldn't create a thread",
  },
  fhra_create_threads: {
    running: "Fhra is creating threads",
    completed: "Fhra created threads",
    failed: "Fhra couldn't create threads",
  },
  fhra_wait_for_threads: {
    running: "Fhra is waiting for threads",
    completed: "Fhra finished waiting for threads",
    failed: "Fhra couldn't wait for threads",
  },
  fhra_send_message: {
    running: "Fhra is sending a message",
    completed: "Fhra sent a message",
    failed: "Fhra couldn't send a message",
  },
  fhra_read_kanban_board: {
    running: "Fhra is reading the board",
    completed: "Fhra read the board",
    failed: "Fhra couldn't read the board",
  },
  fhra_read_kanban_card: {
    running: "Fhra is reading a board card",
    completed: "Fhra read a board card",
    failed: "Fhra couldn't read a board card",
  },
  fhra_create_kanban_task: {
    running: "Fhra is creating a board task",
    completed: "Fhra created a board task",
    failed: "Fhra couldn't create a board task",
  },
  fhra_move_kanban_card: {
    running: "Fhra is moving a board card",
    completed: "Fhra moved a board card",
    failed: "Fhra couldn't move a board card",
  },
  fhra_show_visual: {
    running: "Fhra is showing a visual",
    completed: "Fhra showed a visual",
    failed: "Fhra couldn't show a visual",
  },
  fhra_create_todo: {
    running: "Fhra is adding a to-do",
    completed: "Fhra added a to-do",
    failed: "Fhra couldn't add a to-do",
  },
  fhra_list_todos: {
    running: "Fhra is reading your to-dos",
    completed: "Fhra read your to-dos",
    failed: "Fhra couldn't read your to-dos",
  },
  fhra_update_todo: {
    running: "Fhra is updating a to-do",
    completed: "Fhra updated a to-do",
    failed: "Fhra couldn't update a to-do",
  },
  fhra_interrupt_thread: {
    running: "Fhra is interrupting a thread",
    completed: "Fhra interrupted a thread",
    failed: "Fhra couldn't interrupt a thread",
  },
  fhra_set_thread_title: {
    running: "Fhra is renaming a thread",
    completed: "Fhra renamed a thread",
    failed: "Fhra couldn't rename a thread",
  },
  fhra_set_thread_archived: {
    running: "Fhra is updating a thread",
    completed: "Fhra updated a thread",
    failed: "Fhra couldn't update a thread",
  },
  fhra_create_automation: {
    running: "Fhra is creating an automation",
    completed: "Fhra created an automation",
    failed: "Fhra couldn't create an automation",
  },
  fhra_list_automations: {
    running: "Fhra is listing automations",
    completed: "Fhra listed automations",
    failed: "Fhra couldn't list automations",
  },
  fhra_view_automation: {
    running: "Fhra is viewing an automation",
    completed: "Fhra viewed an automation",
    failed: "Fhra couldn't view an automation",
  },
  fhra_update_automation: {
    running: "Fhra is updating an automation",
    completed: "Fhra updated an automation",
    failed: "Fhra couldn't update an automation",
  },
  fhra_update_automation_memory: {
    running: "Fhra is updating automation memory",
    completed: "Fhra updated automation memory",
    failed: "Fhra couldn't update automation memory",
  },
  fhra_report_automation_result: {
    running: "Fhra is reporting an automation result",
    completed: "Fhra reported an automation result",
    failed: "Fhra couldn't report an automation result",
  },
  fhra_cancel_automation: {
    running: "Fhra is stopping an automation",
    completed: "Fhra stopped an automation",
    failed: "Fhra couldn't stop an automation",
  },
  ...FHRA_BROWSER_TOOL_PRESENTATIONS,
  ...FHRA_COMPUTER_TOOL_PRESENTATIONS,
} as const satisfies Record<string, FhraMcpToolSourcePresentation>;

// Semantic presentation IDs are separate from the source titles used to classify historical events.
const FHRA_MCP_TOOL_PRESENTATION_KEYS = {
  fhra_computer_screenshot: {
    running: "common:fhraIsTakingAScreenshot",
    completed: "common:fhraTookAScreenshot",
    failed: "common:fhraCouldnTFinishTakingAScreenshot",
    cancelled: "common:fhraStoppedTakingAScreenshot",
  },
  fhra_computer_get_state: {
    running: "common:fhraIsReadingTheScreen",
    completed: "common:fhraReadTheScreen",
    failed: "common:fhraCouldnTFinishReadingTheScreen",
    cancelled: "common:fhraStoppedReadingTheScreen",
  },
  fhra_computer_get_screen_size: {
    running: "common:fhraIsMeasuringTheScreen",
    completed: "common:fhraMeasuredTheScreen",
    failed: "common:fhraCouldnTFinishMeasuringTheScreen",
    cancelled: "common:fhraStoppedMeasuringTheScreen",
  },
  fhra_computer_list_windows: {
    running: "common:fhraIsListingWindows",
    completed: "common:fhraListedTheWindows",
    failed: "common:fhraCouldnTFinishListingWindows",
    cancelled: "common:fhraStoppedListingWindows",
  },
  fhra_computer_list_apps: {
    running: "common:fhraIsListingApps",
    completed: "common:fhraListedTheApps",
    failed: "common:fhraCouldnTFinishListingApps",
    cancelled: "common:fhraStoppedListingApps",
  },
  fhra_computer_verify_state: {
    running: "common:fhraIsCheckingDesktopState",
    completed: "common:fhraCheckedDesktopState",
    failed: "common:fhraCouldnTFinishCheckingDesktopState",
    cancelled: "common:fhraStoppedCheckingDesktopState",
  },
  fhra_computer_zoom: {
    running: "common:fhraIsZoomingIntoAWindow",
    completed: "common:fhraZoomedIntoAWindow",
    failed: "common:fhraCouldnTFinishZoomingIntoAWindow",
    cancelled: "common:fhraStoppedZoomingIntoAWindow",
  },
  fhra_computer_get_accessibility_tree: {
    running: "common:fhraIsListingAppsAndWindows",
    completed: "common:fhraListedAppsAndWindows",
    failed: "common:fhraCouldnTFinishListingAppsAndWindows",
    cancelled: "common:fhraStoppedListingAppsAndWindows",
  },
  fhra_computer_get_cursor_position: {
    running: "common:fhraIsReadingTheCursorPosition",
    completed: "common:fhraReadTheCursorPosition",
    failed: "common:fhraCouldnTFinishReadingTheCursorPosition",
    cancelled: "common:fhraStoppedReadingTheCursorPosition",
  },
  fhra_computer_help: {
    running: "common:fhraIsReadingTheComputerPlaybook",
    completed: "common:fhraReadTheComputerPlaybook",
    failed: "common:fhraCouldnTFinishReadingTheComputerPlaybook",
    cancelled: "common:fhraStoppedReadingTheComputerPlaybook",
  },
  fhra_computer_click: {
    running: "common:fhraIsClickingTheDesktop",
    completed: "common:fhraClickedTheDesktop",
    failed: "common:fhraCouldnTFinishClickingTheDesktop",
    cancelled: "common:fhraStoppedClickingTheDesktop",
  },
  fhra_computer_move_cursor: {
    running: "common:fhraIsMovingTheCursor",
    completed: "common:fhraMovedTheCursor",
    failed: "common:fhraCouldnTFinishMovingTheCursor",
    cancelled: "common:fhraStoppedMovingTheCursor",
  },
  fhra_computer_drag: {
    running: "common:fhraIsDraggingOnTheDesktop",
    completed: "common:fhraDraggedOnTheDesktop",
    failed: "common:fhraCouldnTFinishDraggingOnTheDesktop",
    cancelled: "common:fhraStoppedDraggingOnTheDesktop",
  },
  fhra_computer_scroll: {
    running: "common:fhraIsScrollingTheDesktop",
    completed: "common:fhraScrolledTheDesktop",
    failed: "common:fhraCouldnTFinishScrollingTheDesktop",
    cancelled: "common:fhraStoppedScrollingTheDesktop",
  },
  fhra_computer_type_text: {
    running: "common:fhraIsTypingOnTheDesktop",
    completed: "common:fhraTypedOnTheDesktop",
    failed: "common:fhraCouldnTFinishTypingOnTheDesktop",
    cancelled: "common:fhraStoppedTypingOnTheDesktop",
  },
  fhra_computer_press_key: {
    running: "common:fhraIsPressingAKey",
    completed: "common:fhraPressedAKey",
    failed: "common:fhraCouldnTFinishPressingAKey",
    cancelled: "common:fhraStoppedPressingAKey",
  },
  fhra_computer_set_value: {
    running: "common:fhraIsSettingAField",
    completed: "common:fhraSetAField",
    failed: "common:fhraCouldnTFinishSettingAField",
    cancelled: "common:fhraStoppedSettingAField",
  },
  fhra_computer_select_text: {
    running: "common:fhraIsSelectingText",
    completed: "common:fhraSelectedText",
    failed: "common:fhraCouldnTFinishSelectingText",
    cancelled: "common:fhraStoppedSelectingText",
  },
  fhra_computer_perform_action: {
    running: "common:fhraIsActivatingAControl",
    completed: "common:fhraActivatedAControl",
    failed: "common:fhraCouldnTFinishActivatingAControl",
    cancelled: "common:fhraStoppedActivatingAControl",
  },
  fhra_computer_launch_app: {
    running: "common:fhraIsOpeningAnApp",
    completed: "common:fhraOpenedAnApp",
    failed: "common:fhraCouldnTFinishOpeningAnApp",
    cancelled: "common:fhraStoppedOpeningAnApp",
  },
  fhra_computer_activate_window: {
    running: "common:fhraIsActivatingAWindow",
    completed: "common:fhraActivatedAWindow",
    failed: "common:fhraCouldnTFinishActivatingAWindow",
    cancelled: "common:fhraStoppedActivatingAWindow",
  },
  fhra_computer_set_window_frame: {
    running: "common:fhraIsMovingOrResizingAWindow",
    completed: "common:fhraMovedOrResizedAWindow",
    failed: "common:fhraCouldnTFinishMovingOrResizingAWindow",
    cancelled: "common:fhraStoppedMovingOrResizingAWindow",
  },
  fhra_computer_invoke_menu: {
    running: "common:fhraIsInvokingAMenuItem",
    completed: "common:fhraInvokedAMenuItem",
    failed: "common:fhraCouldnTFinishInvokingAMenuItem",
    cancelled: "common:fhraStoppedInvokingAMenuItem",
  },
  fhra_computer_kill_app: {
    running: "common:fhraIsForceQuittingAnApp",
    completed: "common:fhraForceQuitAnApp",
    failed: "common:fhraCouldnTFinishForceQuittingAnApp",
    cancelled: "common:fhraStoppedForceQuittingAnApp",
  },
  fhra_computer_set_window_minimized: {
    running: "common:fhraIsChangingAWindowSVisibility",
    completed: "common:fhraChangedAWindowSVisibility",
    failed: "common:fhraCouldnTFinishChangingAWindowSVisibility",
    cancelled: "common:fhraStoppedChangingAWindowSVisibility",
  },
  fhra_computer_set_app_visibility: {
    running: "common:fhraIsChangingAnAppSVisibility",
    completed: "common:fhraChangedAnAppSVisibility",
    failed: "common:fhraCouldnTFinishChangingAnAppSVisibility",
    cancelled: "common:fhraStoppedChangingAnAppSVisibility",
  },
  fhra_computer_wait: {
    running: "common:fhraIsWaitingForTheDesktop",
    completed: "common:fhraWaitedForTheDesktop",
    failed: "common:fhraCouldnTFinishWaitingForTheDesktop",
    cancelled: "common:fhraStoppedWaitingForTheDesktop",
  },
  fhra_computer_read_clipboard: {
    running: "common:fhraIsReadingTheClipboard",
    completed: "common:fhraReadTheClipboard",
    failed: "common:fhraCouldnTFinishReadingTheClipboard",
    cancelled: "common:fhraStoppedReadingTheClipboard",
  },
  fhra_computer_write_clipboard: {
    running: "common:fhraIsWritingToTheClipboard",
    completed: "common:fhraWroteToTheClipboard",
    failed: "common:fhraCouldnTFinishWritingToTheClipboard",
    cancelled: "common:fhraStoppedWritingToTheClipboard",
  },
  fhra_computer_paste: {
    running: "common:fhraIsPastingText",
    completed: "common:fhraPastedText",
    failed: "common:fhraCouldnTFinishPastingText",
    cancelled: "common:fhraStoppedPastingText",
  },
  fhra_computer_run: {
    running: "common:fhraIsRunningADesktopSequence",
    completed: "common:fhraRanADesktopSequence",
    failed: "common:fhraCouldnTFinishRunningADesktopSequence",
    cancelled: "common:fhraStoppedRunningADesktopSequence",
  },
  fhra_computer_inspect: {
    running: "common:fhraIsInspectingTheComputer",
    completed: "common:fhraInspectedTheComputer",
    failed: "common:fhraCouldnTFinishInspectingTheComputer",
    cancelled: "common:fhraStoppedInspectingTheComputer",
  },
  fhra_computer_spaces: {
    running: "common:fhraIsInspectingDesktopSpaces",
    completed: "common:fhraInspectedDesktopSpaces",
    failed: "common:fhraCouldnTFinishInspectingDesktopSpaces",
    cancelled: "common:fhraStoppedInspectingDesktopSpaces",
  },
  fhra_computer_browser_state: {
    running: "common:fhraIsReadingTheBrowserPage",
    completed: "common:fhraReadTheBrowserPage",
    failed: "common:fhraCouldnTFinishReadingTheBrowserPage",
    cancelled: "common:fhraStoppedReadingTheBrowserPage",
  },
  fhra_computer_browser_prepare: {
    running: "common:fhraIsPreparingABrowser",
    completed: "common:fhraPreparedABrowser",
    failed: "common:fhraCouldnTFinishPreparingABrowser",
    cancelled: "common:fhraStoppedPreparingABrowser",
  },
  fhra_computer_browser_navigate: {
    running: "common:fhraIsOpeningABrowserPage",
    completed: "common:fhraOpenedABrowserPage",
    failed: "common:fhraCouldnTFinishOpeningABrowserPage",
    cancelled: "common:fhraStoppedOpeningABrowserPage",
  },
  fhra_computer_browser_click: {
    running: "common:fhraIsClickingInTheBrowser",
    completed: "common:fhraClickedInTheBrowser",
    failed: "common:fhraCouldnTFinishClickingInTheBrowser",
    cancelled: "common:fhraStoppedClickingInTheBrowser",
  },
  fhra_computer_browser_type: {
    running: "common:fhraIsTypingInABrowserField",
    completed: "common:fhraTypedInABrowserField",
    failed: "common:fhraCouldnTFinishTypingInABrowserField",
    cancelled: "common:fhraStoppedTypingInABrowserField",
  },
  fhra_computer_browser_dialog: {
    running: "common:fhraIsHandlingABrowserDialog",
    completed: "common:fhraHandledABrowserDialog",
    failed: "common:fhraCouldnTFinishHandlingABrowserDialog",
    cancelled: "common:fhraStoppedHandlingABrowserDialog",
  },
  fhra_computer_browser_upload: {
    running: "common:fhraIsAttachingFilesInTheBrowser",
    completed: "common:fhraAttachedFilesInTheBrowser",
    failed: "common:fhraCouldnTFinishAttachingFilesInTheBrowser",
    cancelled: "common:fhraStoppedAttachingFilesInTheBrowser",
  },
  fhra_computer_browser_download: {
    running: "common:fhraIsDownloadingAFile",
    completed: "common:fhraDownloadedAFile",
    failed: "common:fhraCouldnTFinishDownloadingAFile",
    cancelled: "common:fhraStoppedDownloadingAFile",
  },
  fhra_computer_browser_pointer: {
    running: "common:fhraIsUsingThePointerInTheBrowser",
    completed: "common:fhraUsedThePointerInTheBrowser",
    failed: "common:fhraCouldnTFinishUsingThePointerInThe",
    cancelled: "common:fhraStoppedUsingThePointerInTheBrowser",
  },
  fhra_computer_browser_press: {
    running: "common:fhraIsPressingEnterInTheBrowser",
    completed: "common:fhraPressedEnterInTheBrowser",
    failed: "common:fhraCouldnTFinishPressingEnterInTheBrowser",
    cancelled: "common:fhraStoppedPressingEnterInTheBrowser",
  },
  fhra_context: {
    running: "chat:fhraIsCheckingItsContext",
    completed: "chat:fhraCheckedItsContext",
    failed: "chat:fhraCouldnTCheckItsContext",
    cancelled: "common:fhraStoppedCheckingItsContext",
  },
  fhra_capabilities: {
    running: "chat:fhraIsCheckingAvailableAgents",
    completed: "chat:fhraCheckedAvailableAgents",
    failed: "chat:fhraCouldnTCheckAvailableAgents",
    cancelled: "common:fhraStoppedCheckingAvailableAgents",
  },
  fhra_overview: {
    running: "chat:fhraIsGatheringAnOverview",
    completed: "chat:fhraGatheredAnOverview",
    failed: "chat:fhraCouldnTGatherAnOverview",
    cancelled: "common:fhraStoppedGatheringAnOverview",
  },
  fhra_list_allowed_projects: {
    running: "chat:fhraIsListingAllowedProjects",
    completed: "chat:fhraListedAllowedProjects",
    failed: "chat:fhraCouldnTListAllowedProjects",
    cancelled: "common:fhraStoppedListingAllowedProjects",
  },
  fhra_create_task: {
    running: "chat:fhraIsCreatingATask",
    completed: "chat:fhraCreatedATask",
    failed: "chat:fhraCouldnTCreateATask",
    cancelled: "common:fhraStoppedCreatingATask",
  },
  fhra_wait_for_task: {
    running: "chat:fhraIsWaitingForATask",
    completed: "chat:fhraFinishedWaitingForATask",
    failed: "chat:fhraCouldnTWaitForATask",
    cancelled: "common:fhraStoppedWaitingForATask",
  },
  fhra_read_task: {
    running: "chat:fhraIsReadingATask",
    completed: "chat:fhraReadATask",
    failed: "chat:fhraCouldnTReadATask",
    cancelled: "common:fhraStoppedReadingATask",
  },
  fhra_list_projects: {
    running: "chat:fhraIsListingProjects",
    completed: "chat:fhraListedProjects",
    failed: "chat:fhraCouldnTListProjects",
    cancelled: "common:fhraStoppedListingProjects",
  },
  fhra_list_threads: {
    running: "chat:fhraIsListingThreads",
    completed: "chat:fhraListedThreads",
    failed: "chat:fhraCouldnTListThreads",
    cancelled: "common:fhraStoppedListingThreads",
  },
  fhra_read_thread: {
    running: "chat:fhraIsReadingAThread",
    completed: "chat:fhraReadAThread",
    failed: "chat:fhraCouldnTReadAThread",
    cancelled: "common:fhraStoppedReadingAThread",
  },
  fhra_read_thread_activity: {
    running: "chat:fhraIsReadingThreadActivity",
    completed: "chat:fhraReadThreadActivity",
    failed: "chat:fhraCouldnTReadThreadActivity",
    cancelled: "common:fhraStoppedReadingThreadActivity",
  },
  fhra_read_thread_events: {
    running: "chat:fhraIsReadingThreadEvents",
    completed: "chat:fhraReadThreadEvents",
    failed: "chat:fhraCouldnTReadThreadEvents",
    cancelled: "common:fhraStoppedReadingThreadEvents",
  },
  fhra_read_thread_runtime_events: {
    running: "chat:fhraIsReadingThreadRuntimeEvents",
    completed: "chat:fhraReadThreadRuntimeEvents",
    failed: "chat:fhraCouldnTReadThreadRuntimeEvents",
    cancelled: "common:fhraStoppedReadingThreadRuntimeEvents",
  },
  fhra_diagnose_thread: {
    running: "chat:fhraIsDiagnosingAThread",
    completed: "chat:fhraDiagnosedAThread",
    failed: "chat:fhraCouldnTDiagnoseAThread",
    cancelled: "common:fhraStoppedDiagnosingAThread",
  },
  fhra_create_thread: {
    running: "chat:fhraIsCreatingAThread",
    completed: "chat:fhraCreatedAThread",
    failed: "chat:fhraCouldnTCreateAThread",
    cancelled: "common:fhraStoppedCreatingAThread",
  },
  fhra_create_threads: {
    running: "chat:fhraIsCreatingThreads",
    completed: "chat:fhraCreatedThreads",
    failed: "chat:fhraCouldnTCreateThreads",
    cancelled: "common:fhraStoppedCreatingThreads",
  },
  fhra_wait_for_threads: {
    running: "chat:fhraIsWaitingForThreads",
    completed: "chat:fhraFinishedWaitingForThreads",
    failed: "chat:fhraCouldnTWaitForThreads",
    cancelled: "common:fhraStoppedWaitingForThreads",
  },
  fhra_send_message: {
    running: "chat:fhraIsSendingAMessage",
    completed: "chat:fhraSentAMessage",
    failed: "chat:fhraCouldnTSendAMessage",
    cancelled: "common:fhraStoppedSendingAMessage",
  },
  fhra_read_kanban_board: {
    running: "chat:fhraIsReadingTheBoard",
    completed: "chat:fhraReadTheBoard",
    failed: "chat:fhraCouldnTReadTheBoard",
    cancelled: "common:fhraStoppedReadingTheBoard",
  },
  fhra_read_kanban_card: {
    running: "chat:fhraIsReadingABoardCard",
    completed: "chat:fhraReadABoardCard",
    failed: "chat:fhraCouldnTReadABoardCard",
    cancelled: "common:fhraStoppedReadingABoardCard",
  },
  fhra_create_kanban_task: {
    running: "chat:fhraIsCreatingABoardTask",
    completed: "chat:fhraCreatedABoardTask",
    failed: "chat:fhraCouldnTCreateABoardTask",
    cancelled: "common:fhraStoppedCreatingABoardTask",
  },
  fhra_move_kanban_card: {
    running: "chat:fhraIsMovingABoardCard",
    completed: "chat:fhraMovedABoardCard",
    failed: "chat:fhraCouldnTMoveABoardCard",
    cancelled: "common:fhraStoppedMovingABoardCard",
  },
  fhra_show_visual: {
    running: "chat:fhraIsShowingAVisual",
    completed: "chat:fhraShowedAVisual",
    failed: "chat:fhraCouldnTShowAVisual",
    cancelled: "common:fhraStoppedShowingAVisual",
  },
  fhra_create_todo: {
    running: "chat:fhraIsAddingAToDo",
    completed: "chat:fhraAddedAToDo",
    failed: "chat:fhraCouldnTAddAToDo",
    cancelled: "common:fhraStoppedAddingAToDo",
  },
  fhra_list_todos: {
    running: "chat:fhraIsReadingYourToDos",
    completed: "chat:fhraReadYourToDos",
    failed: "chat:fhraCouldnTReadYourToDos",
    cancelled: "common:fhraStoppedReadingYourToDos",
  },
  fhra_update_todo: {
    running: "chat:fhraIsUpdatingAToDo",
    completed: "chat:fhraUpdatedAToDo",
    failed: "chat:fhraCouldnTUpdateAToDo",
    cancelled: "common:fhraStoppedUpdatingAToDo",
  },
  fhra_interrupt_thread: {
    running: "chat:fhraIsInterruptingAThread",
    completed: "chat:fhraInterruptedAThread",
    failed: "chat:fhraCouldnTInterruptAThread",
    cancelled: "common:fhraStoppedInterruptingAThread",
  },
  fhra_set_thread_title: {
    running: "chat:fhraIsRenamingAThread",
    completed: "chat:fhraRenamedAThread",
    failed: "chat:fhraCouldnTRenameAThread",
    cancelled: "common:fhraStoppedRenamingAThread",
  },
  fhra_set_thread_archived: {
    running: "chat:fhraIsUpdatingAThread",
    completed: "chat:fhraUpdatedAThread",
    failed: "chat:fhraCouldnTUpdateAThread",
    cancelled: "common:fhraStoppedUpdatingAThread",
  },
  fhra_create_automation: {
    running: "chat:fhraIsCreatingAnAutomation",
    completed: "chat:fhraCreatedAnAutomation",
    failed: "chat:fhraCouldnTCreateAnAutomation",
    cancelled: "common:fhraStoppedCreatingAnAutomation",
  },
  fhra_list_automations: {
    running: "chat:fhraIsListingAutomations",
    completed: "chat:fhraListedAutomations",
    failed: "chat:fhraCouldnTListAutomations",
    cancelled: "common:fhraStoppedListingAutomations",
  },
  fhra_view_automation: {
    running: "chat:fhraIsViewingAnAutomation",
    completed: "chat:fhraViewedAnAutomation",
    failed: "chat:fhraCouldnTViewAnAutomation",
    cancelled: "common:fhraStoppedViewingAnAutomation",
  },
  fhra_update_automation: {
    running: "chat:fhraIsUpdatingAnAutomation",
    completed: "chat:fhraUpdatedAnAutomation",
    failed: "chat:fhraCouldnTUpdateAnAutomation",
    cancelled: "common:fhraStoppedUpdatingAnAutomation",
  },
  fhra_update_automation_memory: {
    running: "chat:fhraIsUpdatingAutomationMemory",
    completed: "chat:fhraUpdatedAutomationMemory",
    failed: "chat:fhraCouldnTUpdateAutomationMemory",
    cancelled: "common:fhraStoppedUpdatingAutomationMemory",
  },
  fhra_report_automation_result: {
    running: "chat:fhraIsReportingAnAutomationResult",
    completed: "chat:fhraReportedAnAutomationResult",
    failed: "chat:fhraCouldnTReportAnAutomationResult",
    cancelled: "common:fhraStoppedReportingAnAutomationResult",
  },
  fhra_cancel_automation: {
    running: "chat:fhraIsStoppingAnAutomation",
    completed: "chat:fhraStoppedAnAutomation",
    failed: "chat:fhraCouldnTStopAnAutomation",
    cancelled: "common:fhraStoppedStoppingAnAutomation",
  },
  fhra_browser_status: {
    running: "common:checkBrowserStatus",
    completed: "common:checkBrowserStatus",
    failed: "common:checkBrowserStatus",
    cancelled: "common:cancelledCheckBrowserStatus",
  },
  fhra_browser_tabs: {
    running: "common:listBrowserTabs",
    completed: "common:listBrowserTabs",
    failed: "common:listBrowserTabs",
    cancelled: "common:cancelledListBrowserTabs",
  },
  fhra_browser_open: {
    running: "common:openBrowserTab",
    completed: "common:openBrowserTab",
    failed: "common:openBrowserTab",
    cancelled: "common:cancelledOpenBrowserTab",
  },
  fhra_browser_navigate: {
    running: "common:navigateBrowserTab",
    completed: "common:navigateBrowserTab",
    failed: "common:navigateBrowserTab",
    cancelled: "common:cancelledNavigateBrowserTab",
  },
  fhra_browser_back: {
    running: "common:goBackInBrowserHistory",
    completed: "common:goBackInBrowserHistory",
    failed: "common:goBackInBrowserHistory",
    cancelled: "common:cancelledGoBackInBrowserHistory",
  },
  fhra_browser_forward: {
    running: "common:goForwardInBrowserHistory",
    completed: "common:goForwardInBrowserHistory",
    failed: "common:goForwardInBrowserHistory",
    cancelled: "common:cancelledGoForwardInBrowserHistory",
  },
  fhra_browser_reload: {
    running: "common:reloadBrowserPage",
    completed: "common:reloadBrowserPage",
    failed: "common:reloadBrowserPage",
    cancelled: "common:cancelledReloadBrowserPage",
  },
  fhra_browser_resize: {
    running: "common:resizeBrowserViewport",
    completed: "common:resizeBrowserViewport",
    failed: "common:resizeBrowserViewport",
    cancelled: "common:cancelledResizeBrowserViewport",
  },
  fhra_browser_screenshot: {
    running: "common:captureBrowserScreenshot",
    completed: "common:captureBrowserScreenshot",
    failed: "common:captureBrowserScreenshot",
    cancelled: "common:cancelledCaptureBrowserScreenshot",
  },
  fhra_browser_logs: {
    running: "common:readBrowserDiagnostics",
    completed: "common:readBrowserDiagnostics",
    failed: "common:readBrowserDiagnostics",
    cancelled: "common:cancelledReadBrowserDiagnostics",
  },
  fhra_browser_history: {
    running: "common:searchBrowserHistory",
    completed: "common:searchBrowserHistory",
    failed: "common:searchBrowserHistory",
    cancelled: "common:cancelledSearchBrowserHistory",
  },
  fhra_browser_upload: {
    running: "common:uploadWorkspaceFiles",
    completed: "common:uploadWorkspaceFiles",
    failed: "common:uploadWorkspaceFiles",
    cancelled: "common:cancelledUploadWorkspaceFiles",
  },
  fhra_browser_run: {
    running: "common:runBrowserActions",
    completed: "common:runBrowserActions",
    failed: "common:runBrowserActions",
    cancelled: "common:cancelledRunBrowserActions",
  },
  fhra_browser_close: {
    running: "common:closeBrowserTab",
    completed: "common:closeBrowserTab",
    failed: "common:closeBrowserTab",
    cancelled: "common:cancelledCloseBrowserTab",
  },
  fhra_browser_snapshot: {
    running: "chat:snapshotBrowserPage",
    completed: "chat:snapshotBrowserPage",
    failed: "chat:snapshotBrowserPage",
    cancelled: "common:cancelledSnapshotBrowserPage",
  },
  fhra_browser_webmcp_tools: {
    running: "chat:discoverPageWebMCPTools",
    completed: "chat:discoverPageWebMCPTools",
    failed: "chat:discoverPageWebMCPTools",
    cancelled: "common:cancelledDiscoverPageWebMCPTools",
  },
  fhra_browser_webmcp_call: {
    running: "chat:callPageWebMCPTool",
    completed: "chat:callPageWebMCPTool",
    failed: "chat:callPageWebMCPTool",
    cancelled: "common:cancelledCallPageWebMCPTool",
  },
  fhra_browser_click: {
    running: "chat:clickBrowserTarget",
    completed: "chat:clickBrowserTarget",
    failed: "chat:clickBrowserTarget",
    cancelled: "common:cancelledClickBrowserTarget",
  },
  fhra_browser_hover: {
    running: "chat:hoverBrowserTarget",
    completed: "chat:hoverBrowserTarget",
    failed: "chat:hoverBrowserTarget",
    cancelled: "common:cancelledHoverBrowserTarget",
  },
  fhra_browser_drag: {
    running: "chat:dragBetweenBrowserTargets",
    completed: "chat:dragBetweenBrowserTargets",
    failed: "chat:dragBetweenBrowserTargets",
    cancelled: "common:cancelledDragBetweenBrowserTargets",
  },
  fhra_browser_type: {
    running: "chat:typeIntoBrowserTarget",
    completed: "chat:typeIntoBrowserTarget",
    failed: "chat:typeIntoBrowserTarget",
    cancelled: "common:cancelledTypeIntoBrowserTarget",
  },
  fhra_browser_select: {
    running: "chat:selectBrowserOptions",
    completed: "chat:selectBrowserOptions",
    failed: "chat:selectBrowserOptions",
    cancelled: "common:cancelledSelectBrowserOptions",
  },
  fhra_browser_press: {
    running: "chat:pressBrowserKeys",
    completed: "chat:pressBrowserKeys",
    failed: "chat:pressBrowserKeys",
    cancelled: "common:cancelledPressBrowserKeys",
  },
  fhra_browser_scroll: {
    running: "chat:scrollBrowserPage",
    completed: "chat:scrollBrowserPage",
    failed: "chat:scrollBrowserPage",
    cancelled: "common:cancelledScrollBrowserPage",
  },
  fhra_browser_wait: {
    running: "chat:waitForBrowserCondition",
    completed: "chat:waitForBrowserCondition",
    failed: "chat:waitForBrowserCondition",
    cancelled: "common:cancelledWaitForBrowserCondition",
  },
  fhra_browser_evaluate: {
    running: "chat:evaluateBrowserExpression",
    completed: "chat:evaluateBrowserExpression",
    failed: "chat:evaluateBrowserExpression",
    cancelled: "common:cancelledEvaluateBrowserExpression",
  },
} as const satisfies Record<
  keyof typeof FHRA_MCP_TOOL_PRESENTATIONS,
  Record<FhraMcpToolStatus, string>
>;

function normalizeFhraMcpIdentifier(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const FHRA_BROWSER_TOOL_NAME_BY_PRESENTATION = new Map<string, FhraBrowserToolName>(
  BROWSER_HISTORY_TOOL_NAMES.map((toolName) => [
    normalizeFhraMcpIdentifier(BROWSER_HISTORY_TITLES[toolName]),
    `fhra_${toolName}`,
  ]),
);

const FHRA_MCP_TOOL_PRESENTATION_ENTRIES = Object.entries(FHRA_MCP_TOOL_PRESENTATIONS).map(
  ([toolName, presentation]) => ({
    toolName,
    presentation,
    normalizedRunning: normalizeFhraMcpIdentifier(presentation.running),
    normalizedCompleted: normalizeFhraMcpIdentifier(presentation.completed),
    normalizedFailed: normalizeFhraMcpIdentifier(presentation.failed),
  }),
);

function extractFhraMcpToolName(normalizedCandidate: string): string | null {
  if (BROWSER_TOOL_NAME_SET.has(normalizedCandidate)) {
    return `fhra_${normalizedCandidate}`;
  }
  if (normalizedCandidate.startsWith("mcp_fhra_fhra_")) {
    return normalizedCandidate.slice("mcp_fhra_".length);
  }
  if (normalizedCandidate.startsWith("mcp_fhra_")) {
    return `fhra_${normalizedCandidate.slice("mcp_fhra_".length)}`;
  }
  if (normalizedCandidate.startsWith("fhra_fhra_")) {
    return normalizedCandidate.slice("fhra_".length);
  }
  if (normalizedCandidate.startsWith("fhra_")) {
    return normalizedCandidate;
  }
  return null;
}

function resolveFhraBrowserToolName(
  candidates: ReadonlyArray<string | null | undefined>,
): FhraBrowserToolName | null {
  for (const candidate of candidates) {
    if (!candidate) continue;
    const normalizedCandidate = normalizeFhraMcpIdentifier(candidate);
    const extractedToolName = extractFhraMcpToolName(normalizedCandidate);
    const candidateToolName =
      extractedToolName ??
      FHRA_BROWSER_TOOL_NAME_BY_PRESENTATION.get(normalizedCandidate) ??
      normalizedCandidate;
    if (candidateToolName in FHRA_BROWSER_TOOL_PRESENTATIONS) {
      return candidateToolName as FhraBrowserToolName;
    }
  }
  return null;
}

function fallbackFhraMcpToolPresentation(
  toolName: string,
  translate: typeof t,
): FhraMcpToolPresentation {
  const action =
    toolName
      .replace(/^fhra_/, "")
      .replace(/_+/g, " ")
      .trim() || translate("chat:anAction");
  return {
    running: translate("chat:fhraIsHandling", { action }),
    completed: translate("chat:fhraHandled", { action }),
    failed: translate("chat:fhraCouldnTHandle", { action }),
    cancelled: translate("chat:fhraStoppedHandling", { action }),
  };
}

function localizeFhraMcpToolPresentation(
  toolName: keyof typeof FHRA_MCP_TOOL_PRESENTATIONS,
  translate: typeof t,
): FhraMcpToolPresentation {
  const keys = FHRA_MCP_TOOL_PRESENTATION_KEYS[toolName];
  return {
    running: translate(keys.running),
    completed: translate(keys.completed),
    failed: translate(keys.failed),
    cancelled: translate(keys.cancelled),
  };
}

function resolveFhraMcpToolPresentation(
  candidates: ReadonlyArray<string | null | undefined>,
  translate: typeof t,
): FhraMcpToolPresentation | null {
  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }
    const normalizedCandidate = normalizeFhraMcpIdentifier(candidate);
    for (const entry of FHRA_MCP_TOOL_PRESENTATION_ENTRIES) {
      if (
        normalizedCandidate === entry.normalizedRunning ||
        normalizedCandidate === entry.normalizedCompleted ||
        normalizedCandidate === entry.normalizedFailed
      ) {
        return localizeFhraMcpToolPresentation(
          entry.toolName as keyof typeof FHRA_MCP_TOOL_PRESENTATIONS,
          translate,
        );
      }
    }
    const toolName = extractFhraMcpToolName(normalizedCandidate);
    const knownPresentation = toolName
      ? (FHRA_MCP_TOOL_PRESENTATIONS[toolName as keyof typeof FHRA_MCP_TOOL_PRESENTATIONS] as
          | FhraMcpToolSourcePresentation
          | undefined)
      : undefined;
    if (knownPresentation) {
      return localizeFhraMcpToolPresentation(
        toolName as keyof typeof FHRA_MCP_TOOL_PRESENTATIONS,
        translate,
      );
    }
    // Free-text summaries (e.g. reconciler activity lines) can begin with the
    // word "Fhra" and normalize into a fake tool identifier; only
    // identifier-shaped candidates may take an invented fallback presentation.
    if (/\s/.test(candidate.trim())) {
      continue;
    }
    if (normalizedCandidate.startsWith("fhra_is_handling_")) {
      return fallbackFhraMcpToolPresentation(
        `fhra_${normalizedCandidate.slice("fhra_is_handling_".length)}`,
        translate,
      );
    }
    if (normalizedCandidate.startsWith("fhra_handled_")) {
      return fallbackFhraMcpToolPresentation(
        `fhra_${normalizedCandidate.slice("fhra_handled_".length)}`,
        translate,
      );
    }
    if (normalizedCandidate.startsWith("fhra_couldn_t_handle_")) {
      return fallbackFhraMcpToolPresentation(
        `fhra_${normalizedCandidate.slice("fhra_couldn_t_handle_".length)}`,
        translate,
      );
    }
    if (!toolName) {
      continue;
    }
    return fallbackFhraMcpToolPresentation(toolName, translate);
  }
  return null;
}

export type FhraMcpToolStatus = "running" | "completed" | "failed" | "cancelled";

export interface FhraMcpToolTitleInput {
  readonly toolName?: string | null | undefined;
  readonly title?: string | null | undefined;
  readonly fallbackLabel?: string | null | undefined;
  readonly status?: FhraMcpToolStatus | undefined;
}

export function isFhraBrowserToolCall(input: FhraMcpToolTitleInput): boolean {
  return resolveFhraBrowserToolName([input.toolName, input.title, input.fallbackLabel]) !== null;
}

// Every provider exposes Fhra's MCP tools differently: MCP, dynamic, and even
// file-change rows can all represent the same gateway action. Normalize by tool
// identity instead of provider item type so transport details never reach the UI.
export function deriveFhraMcpToolTitle(
  input: FhraMcpToolTitleInput,
  translate: typeof t = t,
): string | null {
  const presentation = resolveFhraMcpToolPresentation(
    [input.toolName, input.title, input.fallbackLabel],
    translate,
  );
  if (!presentation) {
    return null;
  }
  return presentation[input.status ?? "completed"];
}

export function sanitizeFhraMcpToolPreview(
  input: {
    readonly preview?: string | null | undefined;
    readonly heading: string;
    readonly status?: FhraMcpToolStatus | undefined;
  },
  translate: typeof t = t,
): string | null {
  const preview = input.preview?.trim();
  if (!preview) return null;
  const previewTitle = deriveFhraMcpToolTitle({ title: preview, status: input.status }, translate);
  if (
    previewTitle &&
    normalizeToolTextForComparison(previewTitle) === normalizeToolTextForComparison(input.heading)
  ) {
    return null;
  }
  return preview;
}

export function deriveReadableToolTitle(
  input: ReadableToolTitleInput,
  translate: typeof t = t,
): string | null {
  const normalizedTitle = normalizeCompactToolLabel(input.title ?? "");
  const normalizedFallback = normalizeCompactToolLabel(input.fallbackLabel);
  const commandLabel = input.command
    ? deriveReadableCommandDisplay(input.command, input.isRunning, translate).verb
    : null;
  const commandLike = input.itemType === "command_execution" || input.requestKind === "command";

  // Derive a verbal label from requestKind when the title is generic
  const requestKindLabel = humanizeRequestKind(input.requestKind, input.itemType, translate);

  if (normalizedTitle.length > 0 && !isGenericToolTitle(normalizedTitle)) {
    return (input.itemType === "mcp_tool_call" || input.itemType === "dynamic_tool_call") &&
      /[_-]/.test(normalizedTitle)
      ? (normalizeToolDescriptor(normalizedTitle, translate) ?? normalizedTitle)
      : normalizedTitle;
  }

  if (commandLike && commandLabel) {
    return commandLabel;
  }

  const descriptor = normalizeToolDescriptor(
    extractToolDescriptorFromPayload(input.payload),
    translate,
  );
  if (descriptor && !isGenericToolTitle(descriptor)) {
    return descriptor;
  }

  // A generic request kind describes the transport, while the payload can name
  // the actual tool. Only use it after the provider metadata has been checked.
  if (requestKindLabel) {
    return requestKindLabel;
  }

  if (normalizedFallback.length > 0 && !isGenericToolTitle(normalizedFallback)) {
    return normalizedFallback;
  }
  if (normalizedTitle.length > 0) {
    return normalizedTitle;
  }
  if (normalizedFallback.length > 0) {
    return normalizedFallback;
  }
  return null;
}

export interface ReadableCommandDisplay {
  readonly verb: string;
  readonly target: string;
  readonly fullCommand: string;
}

// "read" and "search" split the read-only inspections so a file read and a
// pattern search wear different glyphs; listings (`ls`) are plain commands.
export type CommandVisualKind = "read" | "search" | "git" | "github" | "terminal";

function humanizeRequestKind(
  requestKind: ReadableToolTitleInput["requestKind"],
  itemType: ReadableToolTitleInput["itemType"],
  translate: typeof t,
): string | null {
  if (requestKind === "file-read") return translate("chat:detail_read", { context: "command" });
  if (requestKind === "file-change" || itemType === "file_change")
    return translate("chat:timeline_edited");
  if (requestKind === "tool") return translate("chat:tool");
  // Don't handle command types here — let humanizeCommandToolLabel produce more specific labels
  if (itemType === "web_search") return translate("chat:searchedTheWeb");
  if (itemType === "image_generation") return translate("chat:generatedImage_generatedImage");
  if (itemType === "image_view") return translate("chat:viewedImage");
  if (itemType === "collab_agent_tool_call") return translate("chat:agentTask");
  return null;
}

export function isGenericToolTitle(value: string): boolean {
  const normalized = value
    .toLowerCase()
    .replace(/[^a-z0-9]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (
    normalized === "tool" ||
    normalized === "tool call" ||
    normalized === "dynamic tool call" ||
    normalized === "mcp tool call" ||
    normalized === "agent task" ||
    normalized === "subagent task" ||
    normalized === "task" ||
    normalized === "command run" ||
    normalized === "ran command" ||
    normalized === "running command" ||
    normalized === "command execution" ||
    normalized === "file change" ||
    normalized === "find" ||
    normalized === "read file"
  );
}

function normalizeToolDescriptor(value: string | null, translate: typeof t): string | null {
  if (!value) {
    return null;
  }
  const computerTool = computerToolName(value);
  if (computerTool) {
    return translate(COMPUTER_TOOL_TITLE_KEYS[computerTool], { context: "computerTool" });
  }
  const mcpIdentifier = humanizeMcpToolIdentifier(value);
  if (mcpIdentifier) {
    return mcpIdentifier;
  }
  const normalized = value.replace(/[_-]/g, " ").replace(/\s+/g, " ").trim();
  if (!normalized) {
    return null;
  }
  const dedupedTokens: string[] = [];
  for (const token of normalized.split(" ")) {
    if (dedupedTokens.at(-1)?.toLowerCase() === token.toLowerCase()) {
      continue;
    }
    dedupedTokens.push(token);
  }
  const collapsed = dedupedTokens.join(" ").trim();
  if (!collapsed) {
    return null;
  }
  const lowerCollapsed = collapsed.toLowerCase();
  if (lowerCollapsed === "read") {
    return translate("chat:detail_read", { context: "command" });
  }
  if (lowerCollapsed === "search" || lowerCollapsed === "find" || lowerCollapsed === "searched") {
    return translate("workspace:primaryActions_search");
  }
  const readable = /[_-]/.test(value) ? humanizeMcpToken(collapsed) : collapsed;
  return readable.length > 64 ? `${readable.slice(0, 61).trimEnd()}...` : readable;
}

function humanizeMcpToken(value: string | undefined): string {
  if (!value) {
    return "";
  }
  const normalized = value
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!normalized) {
    return "";
  }

  return normalized
    .split(" ")
    .map((token) => {
      const lower = token.toLowerCase();
      if (lower === "mcp") return "MCP";
      if (token.toUpperCase() === token && token.length <= 5) return token;
      return `${lower.charAt(0).toUpperCase()}${lower.slice(1)}`;
    })
    .join(" ");
}

function extractToolDescriptorFromPayload(
  payload: Record<string, unknown> | null | undefined,
): string | null {
  if (!payload) {
    return null;
  }
  const mcpServerTool = extractMcpServerToolDescriptor(payload, 0);
  if (mcpServerTool) {
    return mcpServerTool;
  }
  const descriptorKeys = ["kind", "name", "tool", "tool_name", "toolName", "title"];
  const candidates: string[] = [];
  collectDescriptorCandidates(payload, descriptorKeys, candidates, 0);
  for (const candidate of candidates) {
    const normalized = candidate.trim();
    if (!normalized) {
      continue;
    }
    if (isGenericToolTitle(normalizeCompactToolLabel(normalized))) {
      continue;
    }
    return normalized;
  }
  return null;
}

function extractMcpServerToolDescriptor(value: unknown, depth: number): string | null {
  const pair = findMcpServerToolPair(value, depth);
  return pair ? humanizeMcpServerTool(pair.server, pair.tool) : null;
}

// Codex reports MCP calls as `{ server, tool }` somewhere inside the payload.
function findMcpServerToolPair(
  value: unknown,
  depth: number,
): { readonly server: string; readonly tool: string } | null {
  if (depth > 4 || !value || typeof value !== "object") {
    return null;
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      const nested = findMcpServerToolPair(entry, depth + 1);
      if (nested) {
        return nested;
      }
    }
    return null;
  }

  const record = value as Record<string, unknown>;
  if (typeof record.server === "string" && typeof record.tool === "string") {
    return { server: record.server, tool: record.tool };
  }
  for (const nestedKey of [
    "item",
    "data",
    "event",
    "payload",
    "result",
    "input",
    "call",
    "invocation",
    "source",
  ]) {
    const nested = findMcpServerToolPair(record[nestedKey], depth + 1);
    if (nested) {
      return nested;
    }
  }
  return null;
}

/**
 * The MCP server behind a tool call: Claude names tools `mcp__<server>__<tool>`,
 * Codex reports a `{ server, tool }` pair in the payload. Null for other tools.
 */
export function extractMcpServerName(
  toolName: string | null | undefined,
  payload: unknown,
): string | null {
  const trimmed = toolName?.trim() ?? "";
  if (trimmed.startsWith("mcp__")) {
    const server = trimmed.split("__")[1]?.trim();
    if (server) return server;
  }
  const server = findMcpServerToolPair(payload, 0)?.server.trim();
  return server ? server : null;
}

function collectDescriptorCandidates(
  value: unknown,
  keys: ReadonlyArray<string>,
  target: string[],
  depth: number,
) {
  if (depth > 4 || target.length >= 24) {
    return;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed) {
      target.push(trimmed);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const entry of value) {
      collectDescriptorCandidates(entry, keys, target, depth + 1);
      if (target.length >= 24) {
        return;
      }
    }
    return;
  }
  if (!value || typeof value !== "object") {
    return;
  }

  const record = value as Record<string, unknown>;
  for (const key of keys) {
    if (typeof record[key] === "string") {
      const trimmed = (record[key] as string).trim();
      if (trimmed) {
        target.push(trimmed);
      }
    }
  }
  for (const nestedKey of ["item", "data", "event", "payload", "result", "input", "tool", "call"]) {
    if (nestedKey in record) {
      collectDescriptorCandidates(record[nestedKey], keys, target, depth + 1);
      if (target.length >= 24) {
        return;
      }
    }
  }
}

// Read-only inspection commands: file reads wear the file glyph, searches and
// finds the magnifier; listings and everything else keep the terminal icon.
// These sets are the single source of truth for both the command labels below
// and the icon decision.
const READ_FILE_COMMAND_TOOLS = new Set(["cat", "nl", "head", "tail", "sed", "less", "more"]);
const SEARCH_COMMAND_TOOLS = new Set(["rg", "grep", "ag", "ack"]);
const FIND_COMMAND_TOOLS = new Set(["find", "fd"]);
const LIST_COMMAND_TOOLS = new Set(["ls"]);

// Derives the compact command sentence shown inline while preserving the full command for hover/detail UI.
export function deriveReadableCommandDisplay(
  rawCommand: string,
  isRunning = false,
  translate: typeof t = t,
): ReadableCommandDisplay {
  const command = stripCommandDisplayWrappers(unwrapShellCommandIfPresent(rawCommand));
  const primaryCommand = firstShellCommandSegment(command);
  const [tool, args] = splitToolAndArgs(primaryCommand);

  if (READ_FILE_COMMAND_TOOLS.has(tool)) {
    return {
      verb: translate(isRunning ? "chat:reading" : "chat:detail_read", { context: "command" }),
      target: lastPathComponents(args, translate("common:file"), translate),
      fullCommand: rawCommand,
    };
  }
  if (SEARCH_COMMAND_TOOLS.has(tool)) {
    return {
      verb: translate(isRunning ? "chat:searching" : "chat:searched", { context: "command" }),
      target: searchSummary(args, translate),
      fullCommand: rawCommand,
    };
  }
  if (LIST_COMMAND_TOOLS.has(tool)) {
    return {
      verb: translate(isRunning ? "chat:listing" : "chat:listed", { context: "command" }),
      target: lastPathComponents(args, translate("workspace:directory"), translate),
      fullCommand: rawCommand,
    };
  }
  if (FIND_COMMAND_TOOLS.has(tool)) {
    return {
      verb: translate(isRunning ? "chat:finding" : "chat:found", { context: "command" }),
      target: findTarget(args, translate("chat:files"), translate),
      fullCommand: rawCommand,
    };
  }

  switch (tool) {
    case "mkdir":
      return {
        verb: translate(isRunning ? "chat:creating" : "settings:created", { context: "command" }),
        target: lastPathComponents(args, translate("workspace:directory"), translate),
        fullCommand: rawCommand,
      };
    case "rm":
      return {
        verb: translate(isRunning ? "chat:removing" : "chat:removed", { context: "command" }),
        target: lastPathComponents(args, translate("common:file"), translate),
        fullCommand: rawCommand,
      };
    case "cp":
    case "mv":
      return {
        verb: translate(
          isRunning
            ? tool === "cp"
              ? "chat:copying"
              : "chat:moving"
            : tool === "cp"
              ? "chat:theme_copied"
              : "chat:moved",
          { context: "command" },
        ),
        target: lastPathComponents(args, translate("common:file"), translate),
        fullCommand: rawCommand,
      };
    case "git":
      return humanizeGitCommand(args, rawCommand, isRunning, translate);
    case "node":
    case "bun":
    case "deno":
    case "python":
    case "python3":
    case "ruby":
    case "perl":
      return {
        verb: translate(isRunning ? "chat:runStatus_running" : "chat:ran", { context: "command" }),
        target: inlineScriptTarget(tool, command, args, translate) ?? compactInlineCommand(command),
        fullCommand: rawCommand,
      };
    case "osascript":
      return {
        verb: translate(isRunning ? "chat:runStatus_running" : "chat:ran", { context: "command" }),
        target: "AppleScript",
        fullCommand: rawCommand,
      };
    default:
      return {
        verb: translate(isRunning ? "chat:runStatus_running" : "chat:ran", { context: "command" }),
        target: compactInlineCommand(command),
        fullCommand: rawCommand,
      };
  }
}

function firstCommandExecutable(rawCommand: string): string {
  const trimmed = rawCommand.trim();
  const match = /^(?:"([^"]+)"|'([^']+)'|(\S+))/u.exec(trimmed);
  const executable = match?.[1] ?? match?.[2] ?? match?.[3] ?? "";
  return executable.split(/[\\/]/u).at(-1)?.toLowerCase() ?? "";
}

// The object half of a command row's sentence ("Searched <for foo in src>"),
// kept short enough to read inline. Shell wrappers that carry no meaning for a
// human (a full pwsh.exe path) collapse to the shell's friendly name.
export function deriveFriendlyCommandTarget(rawCommand: string): string {
  const executable = firstCommandExecutable(rawCommand);
  if (
    executable === "pwsh" ||
    executable === "pwsh.exe" ||
    executable === "powershell" ||
    executable === "powershell.exe"
  ) {
    return "PowerShell";
  }
  if (executable === "cmd" || executable === "cmd.exe") {
    return t("chat:commandPrompt");
  }

  const target = deriveReadableCommandDisplay(rawCommand).target.trim();
  return target.length <= 72 ? target : `${target.slice(0, 69).trimEnd()}…`;
}

// Classifies command rows for transcript glyphs after peeling away shell/env wrappers.
// This keeps `git -C`, `env ... gh`, and `/bin/zsh -lc "cd ... && git ..."` visually branded.
export function resolveCommandVisualKind(rawCommand: string): CommandVisualKind {
  if (deriveCommandReadTargets(rawCommand) !== null) {
    return "read";
  }
  const command = stripCommandDisplayWrappers(unwrapShellCommandIfPresent(rawCommand));
  const [tool] = splitToolAndArgs(firstShellCommandSegment(command));
  if (SEARCH_COMMAND_TOOLS.has(tool) || FIND_COMMAND_TOOLS.has(tool)) {
    return "search";
  }
  if (tool === "git") {
    return "git";
  }
  if (tool === "gh" || tool === "hub") {
    return "github";
  }
  return "terminal";
}

export function deriveInlineCommandCall(rawCommand: string): string {
  return stripCommandDisplayWrappers(unwrapShellCommandIfPresent(rawCommand));
}

// The command a row shows: what actually ran, minus the shell wrapper
// (`/bin/zsh -lc "…"`) and leading `cd <dir> &&` preambles. Pipes, chains and
// quoting stay verbatim, unlike `deriveInlineCommandCall`, which keeps only the
// first pipeline stage for classification.
export function deriveLiteralCommand(rawCommand: string): string {
  let value = rawCommand.trim();
  const lowered = value.toLowerCase();
  for (const prefix of SHELL_WRAPPER_PREFIXES) {
    if (!lowered.startsWith(prefix)) {
      continue;
    }
    value = value.slice(prefix.length).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1).trim();
    }
    break;
  }
  return stripLeadingShellPreambles(value).replace(/\s+/g, " ").trim();
}

// Files a command only reads, or null when the command does anything else.
// A row may say "Read <file>" instead of the literal command only when that
// is the whole story: no pipes, chains, redirects or substitutions, and no
// in-place edit (`sed -i`).
export function deriveCommandReadTargets(rawCommand: string): string[] | null {
  const literal = deriveLiteralCommand(rawCommand);
  if (literal.length === 0 || hasUnquotedShellOperator(literal)) {
    return null;
  }
  const [tool, args] = splitToolAndArgs(stripCommandDisplayWrappers(literal));
  if (!READ_FILE_COMMAND_TOOLS.has(tool)) {
    return null;
  }
  const tokens = tokenizeCommandArgs(args);
  const files: string[] = [];
  let skipNext = false;
  let sedScriptPending = tool === "sed";
  let sedPrintOnly = false;
  for (const token of tokens) {
    if (skipNext) {
      skipNext = false;
      continue;
    }
    if (token.startsWith("-") && token.length > 1) {
      if (tool === "sed") {
        if (token === "-i" || token.startsWith("-i") || token.startsWith("--in-place")) {
          return null;
        }
        if (token === "-n" || token === "--quiet" || token === "--silent") {
          sedPrintOnly = true;
        }
        if (token === "-e" || token === "--expression") {
          sedScriptPending = false;
          skipNext = true;
        }
      }
      if ((tool === "head" || tool === "tail") && (token === "-n" || token === "-c")) {
        skipNext = true;
      }
      continue;
    }
    if (sedScriptPending) {
      sedScriptPending = false;
      continue;
    }
    files.push(compactPath(token));
  }
  if (tool === "sed" && !sedPrintOnly) {
    return null;
  }
  return files.length > 0 ? files : null;
}

const SHELL_WRAPPER_PREFIXES = [
  "/usr/bin/bash -lc ",
  "/usr/bin/bash -c ",
  "/bin/bash -lc ",
  "/bin/bash -c ",
  "/usr/bin/zsh -lc ",
  "/usr/bin/zsh -c ",
  "/bin/zsh -lc ",
  "/bin/zsh -c ",
  "/bin/sh -lc ",
  "/bin/sh -c ",
  "bash -lc ",
  "bash -c ",
  "zsh -lc ",
  "zsh -c ",
  "sh -lc ",
  "sh -c ",
];

// Pipes, chains, redirects, background jobs and substitutions outside quotes.
function hasUnquotedShellOperator(value: string): boolean {
  let quote: '"' | "'" | null = null;
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (char === "\\") {
      index += 1;
      continue;
    }
    if (quote) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    if (
      char === "|" ||
      char === "&" ||
      char === ";" ||
      char === ">" ||
      char === "<" ||
      char === "`" ||
      (char === "$" && value[index + 1] === "(")
    ) {
      return true;
    }
  }
  return false;
}

function humanizeGitCommand(
  args: string,
  rawCommand: string,
  isRunning: boolean,
  translate: typeof t,
): ReadableCommandDisplay {
  const normalizedArgs = stripGitGlobalOptions(args);
  const subcommand = normalizedArgs.split(/\s+/, 1)[0]?.toLowerCase() ?? "";
  switch (subcommand) {
    case "status":
      return {
        verb: translate(isRunning ? "chat:providerModelPicker_checking" : "chat:checked", {
          context: "command",
        }),
        target: "git status",
        fullCommand: rawCommand,
      };
    case "diff":
      return {
        verb: translate(isRunning ? "chat:comparing" : "chat:compared", { context: "command" }),
        target: translate("chat:changes"),
        fullCommand: rawCommand,
      };
    case "show":
      return {
        verb: translate(isRunning ? "chat:inspecting" : "chat:inspected", { context: "command" }),
        target: "commit",
        fullCommand: rawCommand,
      };
    case "log":
      return {
        verb: translate(isRunning ? "chat:reviewing" : "chat:reviewed", { context: "command" }),
        target: translate("chat:gitHistory"),
        fullCommand: rawCommand,
      };
    case "add":
      return {
        verb: translate(isRunning ? "chat:staging" : "git:gitPanel_staged", { context: "command" }),
        target: translate("chat:changes"),
        fullCommand: rawCommand,
      };
    case "commit":
      return {
        verb: translate(isRunning ? "chat:committing" : "chat:committed", { context: "command" }),
        target: translate("chat:changes"),
        fullCommand: rawCommand,
      };
    case "push":
      return {
        verb: translate(isRunning ? "chat:pushing" : "workspace:pushed", { context: "command" }),
        target: translate("chat:toRemote"),
        fullCommand: rawCommand,
      };
    case "pull":
      return {
        verb: translate(isRunning ? "chat:pulling" : "chat:pulled", { context: "command" }),
        target: translate("chat:fromRemote"),
        fullCommand: rawCommand,
      };
    case "checkout":
    case "switch":
      return {
        verb: translate(isRunning ? "chat:switchingTo" : "chat:switchedTo", { context: "command" }),
        target: checkoutTarget(args, translate),
        fullCommand: rawCommand,
      };
    default:
      return {
        verb: translate(isRunning ? "chat:runStatus_running" : "chat:ran", { context: "command" }),
        target: compactInlineCommand(`git ${normalizedArgs}`.trim()),
        fullCommand: rawCommand,
      };
  }
}

function stripGitGlobalOptions(args: string): string {
  const tokens = tokenizeCommandArgs(args);
  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index]!;
    if (token === "-C" || token === "-c" || token === "--git-dir" || token === "--work-tree") {
      index += 2;
      continue;
    }
    if (
      token.startsWith("-C") ||
      token.startsWith("-c") ||
      token.startsWith("--git-dir=") ||
      token.startsWith("--work-tree=")
    ) {
      index += 1;
      continue;
    }
    if (token.startsWith("--")) {
      index += 1;
      continue;
    }
    break;
  }
  return tokens.slice(index).join(" ");
}

function checkoutTarget(args: string, translate: typeof t): string {
  const branch = tokenizeCommandArgs(args).at(-1)?.trim();
  return branch ? branch : translate("common:branch");
}

function lastPathComponents(args: string, fallback: string, translate: typeof t): string {
  const tokens = tokenizeCommandArgs(args);
  for (let index = tokens.length - 1; index >= 0; index -= 1) {
    const token = tokens[index]!.replace(/^['"]|['"]$/g, "");
    if (!token || token.startsWith("-")) {
      continue;
    }
    return compactPath(token, true, translate);
  }
  return fallback;
}

function findTarget(args: string, fallback: string, translate: typeof t): string {
  const tokens = tokenizeCommandArgs(args);
  let skipNext = false;
  for (const token of tokens) {
    if (skipNext) {
      skipNext = false;
      continue;
    }
    if (token.startsWith("-")) {
      if (
        token === "-maxdepth" ||
        token === "-mindepth" ||
        token === "-name" ||
        token === "-type" ||
        token === "-path"
      ) {
        skipNext = true;
      }
      continue;
    }
    return compactPath(token, true, translate);
  }
  return fallback;
}

function compactPath(path: string, localized = false, translate: typeof t = t): string {
  if (path === ".") {
    return localized ? translate("chat:currentDirectory") : "current directory";
  }
  if (path === "..") {
    return localized ? translate("chat:parentDirectory") : "parent directory";
  }
  const parts = path.split(/[\\/]/).filter(Boolean);
  if (parts.length <= 2) {
    return path;
  }
  return parts.slice(-2).join("/");
}

function compactInlineCommand(command: string): string {
  const normalized = command.replace(/\s+/g, " ").trim();
  if (normalized.length <= 140) {
    return normalized;
  }
  return `${normalized.slice(0, 137).trimEnd()}...`;
}

function firstShellCommandSegment(command: string): string {
  const chain = findShellChain(command);
  return chain ? command.slice(0, chain.operatorStart).trim() : command;
}

function inlineScriptTarget(
  tool: string,
  command: string,
  args: string,
  translate: typeof t,
): string | null {
  const normalizedTool = tool === "python3" ? "python" : tool;
  if (containsHeredoc(command) || hasInlineScriptFlag(args)) {
    return translate("chat:script", { tool: normalizedTool });
  }
  return null;
}

function containsHeredoc(command: string): boolean {
  return /(^|\s)<<-?\s*['"]?[A-Za-z0-9_]+/.test(command);
}

function hasInlineScriptFlag(args: string): boolean {
  const tokens = tokenizeCommandArgs(args);
  return tokens.some((token) => token === "-e" || token === "-c" || token.startsWith("-e="));
}

function searchSummary(args: string, translate: typeof t): string {
  const { pattern, path, directoryReference } = extractSearchPatternAndPath(args);
  const displayPath = directoryReference
    ? translate(path === "parent directory" ? "chat:parentDirectory" : "chat:currentDirectory")
    : path;
  if (pattern && path) {
    return translate("chat:forIn", { pattern, path: displayPath });
  }
  if (pattern) {
    return translate("chat:for", { pattern });
  }
  if (path) {
    return translate("chat:in", { path: displayPath });
  }
  return translate("chat:files");
}

function extractSearchPatternAndPath(args: string): {
  pattern: string | null;
  path: string | null;
  directoryReference: boolean;
} {
  const tokens = tokenizeCommandArgs(args);
  let pattern: string | null = null;
  let path: string | null = null;
  let directoryReference = false;
  let skipNext = false;

  for (const token of tokens) {
    if (skipNext) {
      skipNext = false;
      continue;
    }
    if (token.startsWith("-")) {
      if (
        token === "-t" ||
        token === "-g" ||
        token === "--type" ||
        token === "--glob" ||
        token === "--max-count"
      ) {
        skipNext = true;
      }
      continue;
    }
    if (!pattern) {
      const normalizedPattern = normalizeSearchPatternToken(token);
      if (!normalizedPattern) {
        const normalizedPath = normalizeSearchPathToken(token);
        if (normalizedPath && (!path || path === "current directory")) {
          path = normalizedPath;
          directoryReference = token.trim() === "." || token.trim() === "..";
        }
        continue;
      }
      pattern = normalizedPattern;
      continue;
    }
    if (!path || path === "current directory") {
      const normalizedPath = normalizeSearchPathToken(token);
      if (normalizedPath) {
        path = normalizedPath;
        directoryReference = token.trim() === "." || token.trim() === "..";
      }
      continue;
    }
  }

  if (pattern && path === "current directory" && looksLikeSearchPath(pattern)) {
    path = normalizeSearchPathToken(pattern);
    directoryReference = false;
    pattern = null;
  }

  return { pattern, path, directoryReference };
}

function normalizeSearchPatternToken(token: string): string | null {
  const trimmed = token.trim();
  if (!trimmed || trimmed === "." || trimmed === "..") {
    return null;
  }
  if (!/[a-z0-9]/i.test(trimmed)) {
    return null;
  }
  return trimmed.length > 30 ? `${trimmed.slice(0, 27)}...` : trimmed;
}

function normalizeSearchPathToken(token: string): string | null {
  const trimmed = token.trim();
  if (!trimmed) {
    return null;
  }
  return compactPath(trimmed);
}

function looksLikeSearchPath(token: string): boolean {
  return token.includes("/") || token.startsWith(".") || token.includes("\\");
}

function tokenizeCommandArgs(args: string): string[] {
  const tokens: string[] = [];
  let index = 0;

  while (index < args.length) {
    while (args[index] === " ") {
      index += 1;
    }
    if (index >= args.length) {
      break;
    }

    const quote = args[index];
    if (quote === '"' || quote === "'") {
      index += 1;
      let token = "";
      while (index < args.length && args[index] !== quote) {
        if (args[index] === "\\" && index + 1 < args.length) {
          token += args[index + 1];
          index += 2;
          continue;
        }
        token += args[index];
        index += 1;
      }
      if (args[index] === quote) {
        index += 1;
      }
      tokens.push(token);
      continue;
    }

    let token = "";
    while (index < args.length && args[index] !== " ") {
      token += args[index];
      index += 1;
    }
    if (token) {
      tokens.push(token);
    }
  }

  return tokens;
}

function splitToolAndArgs(command: string): [tool: string, args: string] {
  const normalized = command.trim().replace(/\s+/g, " ");
  if (!normalized) {
    return ["", ""];
  }
  const separator = normalized.indexOf(" ");
  if (separator === -1) {
    return [basenameOfPath(normalized).toLowerCase(), ""];
  }
  const tool = basenameOfPath(normalized.slice(0, separator)).toLowerCase();
  const args = normalized.slice(separator + 1).trim();
  return [tool, args];
}

function unwrapShellCommandIfPresent(rawCommand: string): string {
  let value = rawCommand.trim();
  if (!value) {
    return value;
  }

  const lowered = value.toLowerCase();
  for (const prefix of SHELL_WRAPPER_PREFIXES) {
    if (!lowered.startsWith(prefix)) {
      continue;
    }
    value = value.slice(prefix.length).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1).trim();
    }
    value = stripLeadingShellPreambles(value);
    break;
  }

  const pipeIndex = value.indexOf("|");
  if (pipeIndex > 0) {
    value = value.slice(0, pipeIndex).trim();
  }

  return value;
}

function stripLeadingShellPreambles(value: string): string {
  let current = value.trim();
  for (let attempts = 0; attempts < 4; attempts += 1) {
    const chain = findShellChain(current);
    if (!chain) {
      return current;
    }
    const head = current.slice(0, chain.operatorStart).trim();
    if (!isShellSetupPreamble(head)) {
      return current;
    }
    current = current.slice(chain.commandStart).trim();
  }
  return current;
}

function isShellSetupPreamble(value: string): boolean {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return false;
  }
  if (/^(?:builtin\s+)?cd\s+/.test(normalized)) {
    return true;
  }
  if (/^(?:source|\.)\s+/.test(normalized)) {
    return true;
  }
  if (/^set\s+[-+][A-Za-z]/.test(normalized)) {
    return true;
  }
  if (
    /^(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*=[^\s]+(?:\s+[A-Za-z_][A-Za-z0-9_]*=[^\s]+)*$/.test(
      normalized,
    )
  ) {
    return true;
  }
  return false;
}

function findShellChain(value: string): { operatorStart: number; commandStart: number } | null {
  let quote: '"' | "'" | null = null;

  for (let index = 0; index < value.length - 1; index += 1) {
    const char = value[index];
    if (char === "\\" && index + 1 < value.length) {
      index += 1;
      continue;
    }
    if (quote) {
      if (char === quote) {
        quote = null;
      }
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }
    const next = value[index + 1];
    if (char === "&" && next === "&") {
      return { operatorStart: index, commandStart: index + 2 };
    }
    if (char === ";") {
      return { operatorStart: index, commandStart: index + 1 };
    }
  }

  return null;
}

function stripCommandDisplayWrappers(command: string): string {
  let current = command.replace(/\s+/g, " ").trim();
  for (let attempts = 0; attempts < 4; attempts += 1) {
    const [tool, args] = splitToolAndArgs(current);
    const next =
      tool === "env"
        ? stripEnvCommand(args)
        : tool === "timeout" || tool === "gtimeout"
          ? stripTimeoutCommand(args)
          : tool === "nice"
            ? stripNiceCommand(args)
            : tool === "arch"
              ? stripArchCommand(args)
              : tool === "command"
                ? args
                : null;
    if (!next || next === current) {
      return current;
    }
    current = next.trim();
  }
  return current;
}

function stripEnvCommand(args: string): string | null {
  const tokens = tokenizeCommandArgs(args);
  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index]!;
    if (token === "--") {
      index += 1;
      break;
    }
    if (token === "-u" || token === "--unset" || token === "-C" || token === "--chdir") {
      index += 2;
      continue;
    }
    if (token.startsWith("--unset=") || token.startsWith("--chdir=")) {
      index += 1;
      continue;
    }
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(token)) {
      index += 1;
      continue;
    }
    if (token.startsWith("-")) {
      index += 1;
      continue;
    }
    break;
  }
  return index < tokens.length ? tokens.slice(index).join(" ") : null;
}

function stripTimeoutCommand(args: string): string | null {
  const tokens = tokenizeCommandArgs(args);
  let index = 0;
  while (index < tokens.length && tokens[index]?.startsWith("-")) {
    index += tokens[index] === "-s" || tokens[index] === "-k" ? 2 : 1;
  }
  if (index < tokens.length && /^\d+(?:\.\d+)?[smhd]?$/.test(tokens[index]!)) {
    index += 1;
  }
  return index < tokens.length ? tokens.slice(index).join(" ") : null;
}

function stripNiceCommand(args: string): string | null {
  const tokens = tokenizeCommandArgs(args);
  let index = 0;
  if (tokens[index] === "-n") {
    index += 2;
  } else {
    while (tokens[index]?.startsWith("-")) {
      index += 1;
    }
  }
  return index < tokens.length ? tokens.slice(index).join(" ") : null;
}

function stripArchCommand(args: string): string | null {
  const tokens = tokenizeCommandArgs(args);
  let index = 0;
  while (tokens[index]?.startsWith("-")) {
    index += 1;
  }
  return index < tokens.length ? tokens.slice(index).join(" ") : null;
}
