// FILE: appLibrary.logic.ts
// Purpose: The local app/extension catalog, install rules, filtering, and the theme packs
//          those apps bundle for the App Themes library.
// Layer: Web app domain logic
// Exports: catalog types, APP_CATALOG, APP_THEMES, FONT_CATALOG, install/filter helpers,
//          theme and font matching.

import type { ThemePack } from "./theme/theme.logic";

export type AppCategory = "workspace" | "design" | "productivity" | "developer";

export interface CatalogApp {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly publisher: string;
  readonly category: AppCategory;
  readonly icon: string;
  readonly accent: string;
  /** Built-in apps ship with Fhra and cannot be removed. */
  readonly builtIn: boolean;
  readonly themeIds: readonly string[];
}

export interface AppThemePalette {
  readonly accent: string;
  readonly surface: string;
  readonly ink: string;
}

export interface AppTheme {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly appId: string;
  readonly light: AppThemePalette;
  readonly dark: AppThemePalette;
}

export const APP_CATALOG: readonly CatalogApp[] = [
  {
    id: "notes",
    name: "Notes",
    tagline: "Markdown notes stored beside the workspace.",
    publisher: "Fhra",
    category: "workspace",
    icon: "notes",
    accent: "#d99a2b",
    builtIn: true,
    themeIds: ["paper-trail", "margin-note", "mauve-study", "quiet-sage", "dusty-rose"],
  },
  {
    id: "whiteboards",
    name: "Whiteboards",
    tagline: "Freeform sticky notes for sorting ideas out loud.",
    publisher: "Fhra",
    category: "workspace",
    icon: "board",
    accent: "#3f8f6b",
    builtIn: true,
    themeIds: ["studio-cork", "marker-board", "coral-tide", "studio-lilac", "mint-citrus"],
  },
  {
    id: "kanban",
    name: "Kanban",
    tagline: "The board that ships with every project.",
    publisher: "Fhra",
    category: "workspace",
    icon: "kanban-view",
    accent: "#4d7fd6",
    builtIn: true,
    themeIds: ["swimlane", "dusk-harbor", "chartreuse-lane", "sunlit-pastel"],
  },
  {
    id: "canvas",
    name: "Canvas",
    tagline: "Design documents, frames, and pages.",
    publisher: "Fhra",
    category: "design",
    icon: "canvas-grid",
    accent: "#8a6ad4",
    builtIn: true,
    themeIds: ["blueprint", "grid-paper", "sunset-indigo", "berry-dusk", "salt-air"],
  },
  {
    id: "focus-timer",
    name: "Focus Timer",
    tagline: "A quiet countdown above the composer.",
    publisher: "Fhra Labs",
    category: "productivity",
    icon: "hourglass-2",
    accent: "#c9633f",
    builtIn: false,
    themeIds: ["deep-focus", "quiet-hour"],
  },
  {
    id: "release-radar",
    name: "Release Radar",
    tagline: "Watch provider releases and changelogs in one feed.",
    publisher: "Fhra Labs",
    category: "developer",
    icon: "radar",
    accent: "#3a8f9e",
    builtIn: false,
    themeIds: ["night-radar", "signal-green"],
  },
  {
    id: "markdown-press",
    name: "Markdown Press",
    tagline: "Turn a note into a printable page or PDF.",
    publisher: "Community",
    category: "productivity",
    icon: "newspaper",
    accent: "#7d6a55",
    builtIn: false,
    themeIds: ["broadside", "ink-column"],
  },
  {
    id: "palette-studio",
    name: "Palette Studio",
    tagline: "Build accent and surface palettes from an image.",
    publisher: "Community",
    category: "design",
    icon: "color-palette",
    accent: "#b45c9a",
    builtIn: false,
    themeIds: ["vivid-ink", "muted-clay", "chromatic"],
  },
  {
    id: "standup",
    name: "Standup",
    tagline: "A daily thread with yesterday, today, and blockers.",
    publisher: "Fhra Labs",
    category: "productivity",
    icon: "team",
    accent: "#5f8a3d",
    builtIn: false,
    themeIds: ["morning-brief", "brief-blue"],
  },
  {
    id: "inbox-zero",
    name: "Inbox Zero",
    tagline: "Sweep finished GitHub inbox items in one pass.",
    publisher: "Community",
    category: "developer",
    icon: "arrow-inbox",
    accent: "#6f7a8f",
    builtIn: false,
    themeIds: ["empty-tray"],
  },
  {
    id: "snippets",
    name: "Snippets",
    tagline: "Save, tag, and paste reusable code in one keystroke.",
    publisher: "Community",
    category: "developer",
    icon: "code-brackets",
    accent: "#5b6ee1",
    builtIn: false,
    themeIds: ["snippet-slate", "monospace"],
  },
  {
    id: "time-blocks",
    name: "Time Blocks",
    tagline: "Plan the day in calendar blocks instead of a list.",
    publisher: "Fhra Labs",
    category: "productivity",
    icon: "calendar-check",
    accent: "#3f7f6a",
    builtIn: false,
    themeIds: ["blocked-hours"],
  },
  {
    id: "huddle-notes",
    name: "Huddle Notes",
    tagline: "Meeting notes that turn into action items.",
    publisher: "Fhra Labs",
    category: "workspace",
    icon: "bubble-text",
    accent: "#b06a3c",
    builtIn: false,
    themeIds: ["huddle-paper"],
  },
  {
    id: "glyph-studio",
    name: "Glyph Studio",
    tagline: "Draw and export icon sets on a pixel grid.",
    publisher: "Community",
    category: "design",
    icon: "central-icon-system",
    accent: "#6d4fc2",
    builtIn: false,
    themeIds: ["glyph-ink"],
  },
  {
    id: "keyframe",
    name: "Keyframe",
    tagline: "Sketch motion paths and easing curves before you code them.",
    publisher: "Community",
    category: "design",
    icon: "animation-ease",
    accent: "#c9457e",
    builtIn: false,
    themeIds: ["kinetic-cut", "ease-out"],
  },
  {
    id: "soundscape",
    name: "Soundscape",
    tagline: "Lo-fi loops and rain beds for deep work.",
    publisher: "Fhra Labs",
    category: "productivity",
    icon: "headphones",
    accent: "#3a7f8f",
    builtIn: false,
    themeIds: ["lo-fi-loop", "night-rain"],
  },
  {
    id: "carbon-copy",
    name: "Carbon Copy",
    tagline: "Draft, compare, and publish long-form text.",
    publisher: "Community",
    category: "workspace",
    icon: "draft-simple",
    accent: "#7a6a52",
    builtIn: false,
    themeIds: ["carbon-paper"],
  },
  {
    id: "merge-window",
    name: "Merge Window",
    tagline: "Review diffs and stacked branches without leaving the app.",
    publisher: "Fhra Labs",
    category: "developer",
    icon: "git",
    accent: "#4b7a4b",
    builtIn: false,
    themeIds: ["merge-lane", "green-diff"],
  },
  {
    id: "api-bench",
    name: "API Bench",
    tagline: "Send requests, diff responses, and save fixtures.",
    publisher: "Community",
    category: "developer",
    icon: "api-connection",
    accent: "#2f7d8c",
    builtIn: false,
    themeIds: ["request-line"],
  },
  {
    id: "moodboard",
    name: "Moodboard",
    tagline: "Collect references into a visual contact sheet.",
    publisher: "Community",
    category: "design",
    icon: "images-2",
    accent: "#a8567f",
    builtIn: false,
    themeIds: ["contact-sheet"],
  },
  {
    id: "weekly-review",
    name: "Weekly Review",
    tagline: "A Friday checklist for what shipped and what stalled.",
    publisher: "Fhra Labs",
    category: "productivity",
    icon: "checklist",
    accent: "#5f7a3a",
    builtIn: false,
    themeIds: ["friday-note"],
  },
  {
    id: "prompt-vault",
    name: "Prompt Vault",
    tagline: "Keep reusable prompts with variables and versions.",
    publisher: "Community",
    category: "developer",
    icon: "ai-tokens",
    accent: "#8a5cd6",
    builtIn: false,
    themeIds: ["prompt-slate"],
  },
  {
    id: "ship-log",
    name: "Ship Log",
    tagline: "A running changelog generated from merged work.",
    publisher: "Fhra Labs",
    category: "developer",
    icon: "rocket",
    accent: "#c2603c",
    builtIn: false,
    themeIds: ["launch-pad", "hotfix"],
  },
  {
    id: "atlas",
    name: "Atlas",
    tagline: "Pin places and trip plans on a shared map.",
    publisher: "Community",
    category: "workspace",
    icon: "map-edit-flat",
    accent: "#3d7f6f",
    builtIn: false,
    themeIds: ["trail-map", "contour"],
  },
  {
    id: "field-journal",
    name: "Field Journal",
    tagline: "A dated log for observations made away from the desk.",
    publisher: "Community",
    category: "workspace",
    icon: "notebook",
    accent: "#8a6a43",
    builtIn: false,
    themeIds: ["field-paper"],
  },
  {
    id: "triage-desk",
    name: "Triage Desk",
    tagline: "Sort new issues into owners and priorities as they land.",
    publisher: "Fhra Labs",
    category: "workspace",
    icon: "shuffle",
    accent: "#4a6f9e",
    builtIn: false,
    themeIds: ["desk-blue"],
  },
  {
    id: "type-foundry",
    name: "Type Foundry",
    tagline: "Pair typefaces and test the scale on real copy.",
    publisher: "Community",
    category: "design",
    icon: "bold",
    accent: "#7d5a8f",
    builtIn: false,
    themeIds: ["italic-ink"],
  },
  {
    id: "motion-proof",
    name: "Motion Proof",
    tagline: "Preview transitions side by side before you ship them.",
    publisher: "Community",
    category: "design",
    icon: "animation-ease",
    accent: "#5c66b0",
    builtIn: false,
    themeIds: ["reel-grey", "speed-line"],
  },
  {
    id: "mock-server",
    name: "Mock Server",
    tagline: "Spin local fixtures for endpoints that are not ready.",
    publisher: "Fhra Labs",
    category: "developer",
    icon: "server-2",
    accent: "#3a7a6a",
    builtIn: false,
    themeIds: ["fixture-grey"],
  },
  {
    id: "log-lens",
    name: "Log Lens",
    tagline: "Filter, pin, and compare log lines across services.",
    publisher: "Community",
    category: "developer",
    icon: "filter-2",
    accent: "#59637f",
    builtIn: false,
    themeIds: ["log-ink"],
  },
  {
    id: "timezone-desk",
    name: "Time Zone Desk",
    tagline: "Line up working hours across the team's time zones.",
    publisher: "Fhra Labs",
    category: "productivity",
    icon: "globe-2",
    accent: "#3f8f9c",
    builtIn: false,
    themeIds: ["meridian"],
  },
  {
    id: "meeting-cost",
    name: "Meeting Cost",
    tagline: "Price a calendar block in the focus time it costs.",
    publisher: "Community",
    category: "productivity",
    icon: "stopwatch",
    accent: "#b05f3c",
    builtIn: false,
    themeIds: ["meter-red"],
  },
];

export const APP_THEMES: readonly AppTheme[] = [
  {
    id: "paper-trail",
    name: "Paper Trail",
    description: "Warm paper and deep ink for long writing sessions.",
    appId: "notes",
    light: { accent: "#b0741f", surface: "#fbf3e2", ink: "#2c2418" },
    dark: { accent: "#e0b35f", surface: "#211d17", ink: "#f4ecdd" },
  },
  {
    id: "studio-cork",
    name: "Studio Cork",
    description: "Corkboard warmth with a green marker accent.",
    appId: "whiteboards",
    light: { accent: "#2f7d5b", surface: "#f4efe4", ink: "#2b2a26" },
    dark: { accent: "#6fc39b", surface: "#1d211e", ink: "#edf2ee" },
  },
  {
    id: "blueprint",
    name: "Blueprint",
    description: "Drafting-table blue for frames and measurements.",
    appId: "canvas",
    light: { accent: "#2b5fd9", surface: "#f4f7ff", ink: "#172033" },
    dark: { accent: "#7ea6ff", surface: "#111827", ink: "#e8eefc" },
  },
  {
    id: "deep-focus",
    name: "Deep Focus",
    description: "Low-glare ember tones for timed sessions.",
    appId: "focus-timer",
    light: { accent: "#a8441f", surface: "#fbf0ea", ink: "#2d1d18" },
    dark: { accent: "#ff9a6b", surface: "#1b1512", ink: "#f7e8e1" },
  },
  {
    id: "night-radar",
    name: "Night Radar",
    description: "Cool sea glass for reading release feeds after dark.",
    appId: "release-radar",
    light: { accent: "#1f7d8c", surface: "#eef8f9", ink: "#13272b" },
    dark: { accent: "#63d4e2", surface: "#0d1b1e", ink: "#e4f5f7" },
  },
  {
    id: "broadside",
    name: "Broadside",
    description: "Newspaper grey and a red editor's pencil.",
    appId: "markdown-press",
    light: { accent: "#a33124", surface: "#f6f4ef", ink: "#1f1d1a" },
    dark: { accent: "#e88373", surface: "#1a1917", ink: "#f1ede6" },
  },
  {
    id: "vivid-ink",
    name: "Vivid Ink",
    description: "Saturated magenta against a clean sheet.",
    appId: "palette-studio",
    light: { accent: "#b0247f", surface: "#fdf4fa", ink: "#2b1424" },
    dark: { accent: "#ff74c8", surface: "#1e1119", ink: "#fbe6f4" },
  },
  {
    id: "muted-clay",
    name: "Muted Clay",
    description: "Soft terracotta for a calmer design desk.",
    appId: "palette-studio",
    light: { accent: "#a65b45", surface: "#f7f1ec", ink: "#2c211c" },
    dark: { accent: "#e0a188", surface: "#1d1714", ink: "#f2e8e2" },
  },
  {
    id: "morning-brief",
    name: "Morning Brief",
    description: "Fresh green and daylight paper for standups.",
    appId: "standup",
    light: { accent: "#4c7a27", surface: "#f5f9ee", ink: "#1f2a16" },
    dark: { accent: "#a5d46f", surface: "#161d12", ink: "#edf6e2" },
  },
  {
    id: "snippet-slate",
    name: "Snippet Slate",
    description: "Cool indigo for a tidy shelf of reusable code.",
    appId: "snippets",
    light: { accent: "#4f5fd0", surface: "#f3f4fd", ink: "#1b1d33" },
    dark: { accent: "#9aa6ff", surface: "#131523", ink: "#e9ebff" },
  },
  {
    id: "blocked-hours",
    name: "Blocked Hours",
    description: "Calm forest green for days planned in blocks.",
    appId: "time-blocks",
    light: { accent: "#2f7057", surface: "#eef7f1", ink: "#14251d" },
    dark: { accent: "#6fc9a4", surface: "#101d17", ink: "#e3f4eb" },
  },
  {
    id: "huddle-paper",
    name: "Huddle Paper",
    description: "Warm ochre for notes taken mid-conversation.",
    appId: "huddle-notes",
    light: { accent: "#9a5327", surface: "#fdf3ea", ink: "#2b1e14" },
    dark: { accent: "#f0a06b", surface: "#1e1712", ink: "#f8e9dd" },
  },
  {
    id: "glyph-ink",
    name: "Glyph Ink",
    description: "Violet ink on a bright drafting sheet.",
    appId: "glyph-studio",
    light: { accent: "#5b3fb0", surface: "#f5f2fd", ink: "#1e1730" },
    dark: { accent: "#a98bff", surface: "#16121f", ink: "#eee8ff" },
  },
  {
    id: "kinetic-cut",
    name: "Kinetic Cut",
    description: "High-energy pink for motion and timing work.",
    appId: "keyframe",
    light: { accent: "#b03568", surface: "#fdf1f6", ink: "#2b1220" },
    dark: { accent: "#ff86b7", surface: "#1c1016", ink: "#ffe4ef" },
  },
  {
    id: "lo-fi-loop",
    name: "Lo-Fi Loop",
    description: "Sea-glass teal for long stretches of quiet focus.",
    appId: "soundscape",
    light: { accent: "#2c6f7d", surface: "#eef8f9", ink: "#122428" },
    dark: { accent: "#66c6d6", surface: "#0e1a1d", ink: "#e2f4f7" },
  },
  {
    id: "carbon-paper",
    name: "Carbon Paper",
    description: "Ageing paper and soft graphite for drafts.",
    appId: "carbon-copy",
    light: { accent: "#6b5a43", surface: "#f8f4ec", ink: "#262019" },
    dark: { accent: "#c9b18e", surface: "#1a1712", ink: "#f0e9dc" },
  },
  {
    id: "merge-lane",
    name: "Merge Lane",
    description: "Muted green lanes for branch and diff review.",
    appId: "merge-window",
    light: { accent: "#3d6b3d", surface: "#f1f8f1", ink: "#18261a" },
    dark: { accent: "#86c986", surface: "#121d13", ink: "#e6f4e6" },
  },
  {
    id: "request-line",
    name: "Request Line",
    description: "Terminal cyan for request and response logs.",
    appId: "api-bench",
    light: { accent: "#1f6f7d", surface: "#edf8fa", ink: "#102428" },
    dark: { accent: "#67cddd", surface: "#091a1e", ink: "#e2f5f9" },
  },
  {
    id: "contact-sheet",
    name: "Contact Sheet",
    description: "Raspberry tones for a wall of visual references.",
    appId: "moodboard",
    light: { accent: "#93436a", surface: "#fdf2f7", ink: "#2a1520" },
    dark: { accent: "#f08ab5", surface: "#1d1117", ink: "#fbe6ef" },
  },
  {
    id: "friday-note",
    name: "Friday Note",
    description: "Late-week green for honest review notes.",
    appId: "weekly-review",
    light: { accent: "#4d6b2b", surface: "#f5f9ed", ink: "#1d2814" },
    dark: { accent: "#abd873", surface: "#161d10", ink: "#edf6e1" },
  },
  {
    id: "prompt-slate",
    name: "Prompt Slate",
    description: "Deep violet for a versioned prompt shelf.",
    appId: "prompt-vault",
    light: { accent: "#7147c2", surface: "#f5f1fe", ink: "#221636" },
    dark: { accent: "#b79aff", surface: "#171123", ink: "#f0e9ff" },
  },
  {
    id: "launch-pad",
    name: "Launch Pad",
    description: "Cape-orange highlights for a shipping log.",
    appId: "ship-log",
    light: { accent: "#a94a28", surface: "#fdf2ec", ink: "#2c1912" },
    dark: { accent: "#ff9f75", surface: "#1d1410", ink: "#f9e7dd" },
  },
  {
    id: "trail-map",
    name: "Trail Map",
    description: "Deep trail green for places and routes.",
    appId: "atlas",
    light: { accent: "#2d6f5f", surface: "#eef8f4", ink: "#12241f" },
    dark: { accent: "#6fcfb4", surface: "#0d1c18", ink: "#e2f4ee" },
  },
  {
    id: "margin-note",
    name: "Margin Note",
    description: "Amber pencil marks in the margin of warm paper.",
    appId: "notes",
    light: { accent: "#9c631f", surface: "#fdf6e8", ink: "#2a2114" },
    dark: { accent: "#e6b568", surface: "#201b14", ink: "#f6eedd" },
  },
  {
    id: "marker-board",
    name: "Marker Board",
    description: "Whiteboard green with a dry-erase sheen.",
    appId: "whiteboards",
    light: { accent: "#2f7a5d", surface: "#f1f8f4", ink: "#14261e" },
    dark: { accent: "#6fc7a1", surface: "#101e18", ink: "#e6f5ed" },
  },
  {
    id: "swimlane",
    name: "Swimlane",
    description: "Column blue for boards that never stop moving.",
    appId: "kanban",
    light: { accent: "#3d6cc2", surface: "#f2f6fd", ink: "#141f33" },
    dark: { accent: "#7fa8ff", surface: "#0f1624", ink: "#e6eeff" },
  },
  {
    id: "empty-tray",
    name: "Empty Tray",
    description: "Steel grey for an inbox that ends at zero.",
    appId: "inbox-zero",
    light: { accent: "#5a6b85", surface: "#f2f5f9", ink: "#18202c" },
    dark: { accent: "#9db2cf", surface: "#121821", ink: "#e9eef6" },
  },
  {
    id: "grid-paper",
    name: "Grid Paper",
    description: "Drafting blue on a fresh sheet of graph paper.",
    appId: "canvas",
    light: { accent: "#3266b8", surface: "#f3f7ff", ink: "#152136" },
    dark: { accent: "#84aefc", surface: "#101827", ink: "#e6eefc" },
  },
  {
    id: "quiet-hour",
    name: "Quiet Hour",
    description: "Soft ember light for an hour with no notifications.",
    appId: "focus-timer",
    light: { accent: "#a34828", surface: "#fbf1ec", ink: "#2c1b15" },
    dark: { accent: "#f0946b", surface: "#1c1512", ink: "#f8e7df" },
  },
  {
    id: "signal-green",
    name: "Signal Green",
    description: "Release-ready green for a feed that stays current.",
    appId: "release-radar",
    light: { accent: "#1f7d5c", surface: "#edf9f4", ink: "#10261e" },
    dark: { accent: "#5fd6a8", surface: "#0b1c17", ink: "#e2f7ef" },
  },
  {
    id: "ink-column",
    name: "Ink & Column",
    description: "Editorial red and newsprint for finished drafts.",
    appId: "markdown-press",
    light: { accent: "#7c2f2a", surface: "#f9f3f1", ink: "#241513" },
    dark: { accent: "#e08a80", surface: "#1a1211", ink: "#f4e7e4" },
  },
  {
    id: "chromatic",
    name: "Chromatic",
    description: "A brighter violet for saturated palettes.",
    appId: "palette-studio",
    light: { accent: "#6f45b8", surface: "#f6f2fe", ink: "#211735" },
    dark: { accent: "#b191fb", surface: "#161121", ink: "#eee9ff" },
  },
  {
    id: "brief-blue",
    name: "Brief Blue",
    description: "Clear morning blue for a short standup.",
    appId: "standup",
    light: { accent: "#2f6f9c", surface: "#eef6fb", ink: "#12222c" },
    dark: { accent: "#74c1ea", surface: "#0e1a21", ink: "#e4f3fa" },
  },
  {
    id: "monospace",
    name: "Monospace",
    description: "Slate and steel for a shelf of typed snippets.",
    appId: "snippets",
    light: { accent: "#4f5f78", surface: "#f2f4f8", ink: "#182029" },
    dark: { accent: "#9db0cc", surface: "#121821", ink: "#e9eef7" },
  },
  {
    id: "night-rain",
    name: "Night Rain",
    description: "Rainy blue for loops that run past midnight.",
    appId: "soundscape",
    light: { accent: "#3a5b7a", surface: "#f0f5fa", ink: "#141f2c" },
    dark: { accent: "#7fb0d8", surface: "#0d141b", ink: "#e4eef7" },
  },
  {
    id: "green-diff",
    name: "Green Diff",
    description: "Added-line green for focused code review.",
    appId: "merge-window",
    light: { accent: "#356b3b", surface: "#f0f8f1", ink: "#172619" },
    dark: { accent: "#82cd88", surface: "#111d12", ink: "#e6f5e7" },
  },
  {
    id: "hotfix",
    name: "Hotfix",
    description: "Alarm red for the release that goes out tonight.",
    appId: "ship-log",
    light: { accent: "#b03a2c", surface: "#fcf2ef", ink: "#2b1511" },
    dark: { accent: "#ff8f7a", surface: "#1e1210", ink: "#f9e6e1" },
  },
  {
    id: "contour",
    name: "Contour",
    description: "Map olive with fine contour lines.",
    appId: "atlas",
    light: { accent: "#5a6b3d", surface: "#f5f7ee", ink: "#22281a" },
    dark: { accent: "#b5c982", surface: "#191d12", ink: "#eef3e1" },
  },
  {
    id: "ease-out",
    name: "Ease Out",
    description: "Motion magenta that settles instead of snapping.",
    appId: "keyframe",
    light: { accent: "#a0488a", surface: "#fbf2f9", ink: "#2a1626" },
    dark: { accent: "#ef8fd4", surface: "#1c111a", ink: "#fae6f4" },
  },
  {
    id: "field-paper",
    name: "Field Paper",
    description: "Kraft stock and pencil grey for dated notes.",
    appId: "field-journal",
    light: { accent: "#8a6a43", surface: "#f8f3e9", ink: "#261f16" },
    dark: { accent: "#d6b184", surface: "#1b1710", ink: "#f3ece0" },
  },
  {
    id: "desk-blue",
    name: "Desk Blue",
    description: "Triage blue for a queue that gets shorter.",
    appId: "triage-desk",
    light: { accent: "#345d8c", surface: "#f1f5fa", ink: "#14202c" },
    dark: { accent: "#7fb0e0", surface: "#0f1720", ink: "#e5eefa" },
  },
  {
    id: "italic-ink",
    name: "Italic Ink",
    description: "Plum ink for specimen sheets and scale tests.",
    appId: "type-foundry",
    light: { accent: "#684388", surface: "#f7f2fb", ink: "#20162b" },
    dark: { accent: "#bd97e0", surface: "#151020", ink: "#eee6f8" },
  },
  {
    id: "reel-grey",
    name: "Reel Grey",
    description: "Projector grey for reviewing motion frames.",
    appId: "motion-proof",
    light: { accent: "#4a5470", surface: "#f2f4f8", ink: "#161b25" },
    dark: { accent: "#9daac6", surface: "#10141c", ink: "#e8ecf5" },
  },
  {
    id: "speed-line",
    name: "Speed Line",
    description: "Electric indigo for fast transitions and fades.",
    appId: "motion-proof",
    light: { accent: "#3f4ecf", surface: "#f2f3fe", ink: "#151a33" },
    dark: { accent: "#8f9bff", surface: "#0f1223", ink: "#e7eaff" },
  },
  {
    id: "fixture-grey",
    name: "Fixture Grey",
    description: "Quiet stone for stub responses that stay put.",
    appId: "mock-server",
    light: { accent: "#2f6f61", surface: "#eef7f3", ink: "#11241f" },
    dark: { accent: "#6fd0b6", surface: "#0c1a16", ink: "#e2f4ee" },
  },
  {
    id: "log-ink",
    name: "Log Ink",
    description: "Console navy for lines you keep pinned.",
    appId: "log-lens",
    light: { accent: "#3f4d6b", surface: "#f1f3f8", ink: "#141a26" },
    dark: { accent: "#9bb0d2", surface: "#0f1520", ink: "#e6edf8" },
  },
  {
    id: "meridian",
    name: "Meridian",
    description: "Sea-glass teal for hours spread across zones.",
    appId: "timezone-desk",
    light: { accent: "#2b7a85", surface: "#eef8f9", ink: "#12262a" },
    dark: { accent: "#6fd2dd", surface: "#0d1a1d", ink: "#e2f4f7" },
  },
  {
    id: "meter-red",
    name: "Meter Red",
    description: "Running-cost red for time spent in meetings.",
    appId: "meeting-cost",
    light: { accent: "#a94a28", surface: "#fcf1ec", ink: "#2b1b13" },
    dark: { accent: "#ff9d76", surface: "#1e1410", ink: "#f9e8e0" },
  },
  // Palettes from colorhunt.co's popular collection, mixed into Fhra's accent,
  // surface, and ink roles for the built-in apps. The palette URL above each
  // theme names the four colorhunt colors its light and dark variants come from.
  {
    id: "mauve-study",
    name: "Mauve Study",
    description: "Plum annotations on warm cream for notes kept in the margins.",
    appId: "notes",
    // colorhunt.co/palette/774d78af8eb1b7d0ccf1e3c4
    light: { accent: "#725c73", surface: "#faf5ea", ink: "#3c273c" },
    dark: { accent: "#bfa5c1", surface: "#211622", ink: "#f4e9d0" },
  },
  {
    id: "quiet-sage",
    name: "Quiet Sage",
    description: "Cream stock and olive ink for notes read back a week later.",
    appId: "notes",
    // colorhunt.co/palette/654d3e8d9059c5c598f5eecd
    light: { accent: "#717347", surface: "#f7f1d5", ink: "#382a22" },
    dark: { accent: "#cbcba2", surface: "#2d231c", ink: "#f7f1d5" },
  },
  {
    id: "dusty-rose",
    name: "Dusty Rose",
    description: "Mauve and blush ink for soft drafts and second passes.",
    appId: "notes",
    // colorhunt.co/palette/fbebdaf8bed7c092ad92745b
    light: { accent: "#7d5f70", surface: "#fceee0", ink: "#493a2e" },
    dark: { accent: "#f9c5db", surface: "#2b221b", ink: "#fcefe1" },
  },
  {
    id: "coral-tide",
    name: "Coral Tide",
    description: "Coral markers on a board washed in sea teal.",
    appId: "whiteboards",
    // colorhunt.co/palette/194350ff8882ffc2b49dbeb8
    light: { accent: "#99524e", surface: "#ecf3f1", ink: "#143640" },
    dark: { accent: "#ffc8bc", surface: "#102c34", ink: "#c9dbd8" },
  },
  {
    id: "studio-lilac",
    name: "Studio Lilac",
    description: "Lilac and indigo on cream for late planning sessions.",
    appId: "whiteboards",
    // colorhunt.co/palette/00105b6061b6c9b5e0fcf9ec
    light: { accent: "#5657a4", surface: "#fdfaf0", ink: "#000d49" },
    dark: { accent: "#d1c0e5", surface: "#000a37", ink: "#fcf9ed" },
  },
  {
    id: "mint-citrus",
    name: "Mint Citrus",
    description: "Mint board with citrus markers for quick sorting.",
    appId: "whiteboards",
    // colorhunt.co/palette/e65747f5c46bfaeb9590dcca
    light: { accent: "#c44a3c", surface: "#def5ef", ink: "#511e19" },
    dark: { accent: "#f6c772", surface: "#230d0b", ink: "#fbefaa" },
  },
  {
    id: "dusk-harbor",
    name: "Dusk Harbor",
    description: "Harbour teal against night navy for boards after hours.",
    appId: "kanban",
    // colorhunt.co/palette/0b132b1c25413a506b5bc0be
    light: { accent: "#356f6e", surface: "#ecf7f7", ink: "#161e34" },
    dark: { accent: "#6bc6c5", surface: "#080d1e", ink: "#b5e3e2" },
  },
  {
    id: "chartreuse-lane",
    name: "Chartreuse Lane",
    description: "Deep blue lanes edged in chartreuse for busy boards.",
    appId: "kanban",
    // colorhunt.co/palette/fbfdd8cfd66153a2c7324e90
    light: { accent: "#2d4682", surface: "#fcfde0", ink: "#0e1628" },
    dark: { accent: "#d1d869", surface: "#0f172b", ink: "#fcfdde" },
  },
  {
    id: "sunlit-pastel",
    name: "Sunlit Pastel",
    description: "Sunlit cream and teal for a board that stays calm.",
    appId: "kanban",
    // colorhunt.co/palette/ffefd26ab0aff5a89afff2a5
    light: { accent: "#457272", surface: "#fff3dd", ink: "#203535" },
    dark: { accent: "#f6b1a4", surface: "#101a1a", ink: "#fff2db" },
  },
  {
    id: "sunset-indigo",
    name: "Sunset Indigo",
    description: "Sunset orange over deep indigo for frame studies.",
    appId: "canvas",
    // colorhunt.co/palette/16115e3730aaff653fffc85c
    light: { accent: "#943b25", surface: "#fff0d1", ink: "#110d47" },
    dark: { accent: "#ffcb64", surface: "#0d0a38", ink: "#ffde9d" },
  },
  {
    id: "berry-dusk",
    name: "Berry Dusk",
    description: "Berry magenta and indigo for color explorations.",
    appId: "canvas",
    // colorhunt.co/palette/1d356d52366f86396ec23e73
    light: { accent: "#8c2d53", surface: "#faf0f4", ink: "#14254c" },
    dark: { accent: "#dd95b2", surface: "#101d3c", ink: "#f2d5e0" },
  },
  {
    id: "salt-air",
    name: "Salt Air",
    description: "Sky blue and sun-bleached sand for open pages.",
    appId: "canvas",
    // colorhunt.co/palette/f4baa3f4f0e2a6c8e2619dc6
    light: { accent: "#446e8b", surface: "#f5f2e5", ink: "#253c4b" },
    dark: { accent: "#f6c4b1", surface: "#15232c", ink: "#f5f2e5" },
  },
];

const APP_BY_ID = new Map(APP_CATALOG.map((app) => [app.id, app]));

export function appById(id: string): CatalogApp | null {
  return APP_BY_ID.get(id) ?? null;
}

/** Built-in apps are always available; installed ids only track the extras. */
export function isAppInstalled(
  app: Pick<CatalogApp, "id" | "builtIn">,
  installedAppIds: readonly string[],
): boolean {
  return app.builtIn || installedAppIds.includes(app.id);
}

export function canUninstallApp(app: Pick<CatalogApp, "builtIn">): boolean {
  return !app.builtIn;
}

/** Toggles an extra app; built-in apps keep their install state. */
export function toggleInstalledApp(
  installedAppIds: readonly string[],
  app: Pick<CatalogApp, "id" | "builtIn">,
): string[] {
  if (!canUninstallApp(app)) return [...installedAppIds];
  return installedAppIds.includes(app.id)
    ? installedAppIds.filter((id) => id !== app.id)
    : [...installedAppIds, app.id];
}

export interface AppFilter {
  readonly query: string;
  readonly category: AppCategory | null;
  readonly installedOnly?: boolean;
  readonly installedAppIds?: readonly string[];
}

/**
 * Filters the catalog and lists installed apps first, so a saved install stays visible
 * above the rest of the shelf. Built-in apps always count as installed.
 */
export function filterApps(apps: readonly CatalogApp[], input: AppFilter): CatalogApp[] {
  const query = input.query.trim().toLowerCase();
  const installedAppIds = input.installedAppIds ?? [];
  return apps
    .filter((app) => {
      if (input.installedOnly === true && !isAppInstalled(app, installedAppIds)) return false;
      if (input.category !== null && app.category !== input.category) return false;
      if (query.length === 0) return true;
      return (
        app.name.toLowerCase().includes(query) ||
        app.tagline.toLowerCase().includes(query) ||
        app.publisher.toLowerCase().includes(query)
      );
    })
    .toSorted(
      (left, right) =>
        Number(isAppInstalled(right, installedAppIds)) -
        Number(isAppInstalled(left, installedAppIds)),
    );
}

export function installedAppCount(apps: readonly CatalogApp[], installedAppIds: readonly string[]) {
  return apps.filter((app) => isAppInstalled(app, installedAppIds)).length;
}

export const APP_CATEGORY_LABELS: Record<AppCategory, string> = {
  workspace: "apps_category_workspace",
  design: "apps_category_design",
  productivity: "apps_category_productivity",
  developer: "apps_category_developer",
};

export function themesForApp(appId: string): AppTheme[] {
  return APP_THEMES.filter((theme) => theme.appId === appId);
}

export function themeById(id: string): AppTheme | null {
  return APP_THEMES.find((theme) => theme.id === id) ?? null;
}

/** Themes whose app is installed (built-ins count as installed). */
export function availableThemes(
  installedAppIds: readonly string[],
  input?: { readonly installedOnly?: boolean },
): AppTheme[] {
  if (!input?.installedOnly) return [...APP_THEMES];
  return APP_THEMES.filter((theme) => {
    const app = appById(theme.appId);
    return app !== null && isAppInstalled(app, installedAppIds);
  });
}

/** Whether the active theme pack already carries this app theme's palette. */
export function themeMatchesPack(theme: AppTheme, pack: ThemePack, variant: "light" | "dark") {
  const palette = variant === "light" ? theme.light : theme.dark;
  const color = pack.theme;
  return (
    color.accent.toLowerCase() === palette.accent.toLowerCase() &&
    color.surface.toLowerCase() === palette.surface.toLowerCase() &&
    color.ink.toLowerCase() === palette.ink.toLowerCase()
  );
}

// ─── Font catalog ────────────────────────────────────────────────────────

export type AppFontKind = "interface" | "display" | "code";

/** Which theme face an applied font takes: the interface face or the code face. */
export type AppFontTarget = "ui" | "code";

export interface CatalogFont {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** CSS font-family value written to the theme pack when the font is applied. */
  readonly family: string;
  readonly kind: AppFontKind;
  /** Faces this font can take, so a mono is never offered as the interface face. */
  readonly targets: readonly AppFontTarget[];
  /** Bundled with Fhra (a webfont or the self-hosted variable font) vs a system font. */
  readonly bundled: boolean;
}

export const FONT_CATALOG: readonly CatalogFont[] = [
  {
    id: "dm-sans",
    name: "DM Sans",
    description: "Fhra's default interface face: a low-contrast geometric sans.",
    family: "DM Sans",
    kind: "interface",
    targets: ["ui"],
    bundled: true,
  },
  {
    id: "inter",
    name: "Inter",
    description: "Screen-tuned grotesque that stays legible at dense UI sizes.",
    family: "Inter",
    kind: "interface",
    targets: ["ui"],
    bundled: true,
  },
  {
    id: "geist",
    name: "Geist",
    description: "A restrained neutral sans for a quieter, flatter shell.",
    family: "Geist",
    kind: "interface",
    targets: ["ui"],
    bundled: true,
  },
  {
    id: "system-ui",
    name: "System UI",
    description: "The native stack (SF Pro on macOS) instead of a bundled face.",
    family: "system-ui",
    kind: "interface",
    targets: ["ui"],
    bundled: false,
  },
  {
    id: "cal-sans",
    name: "Cal Sans",
    description: "A tall display sans for mastheads and panel titles.",
    family: "Cal Sans",
    kind: "display",
    targets: ["ui"],
    bundled: true,
  },
  {
    id: "fraunces",
    name: "Fraunces",
    description: "The editorial serif Fhra already uses for panel titles.",
    family: "Fraunces",
    kind: "display",
    targets: ["ui"],
    bundled: true,
  },
  {
    id: "geist-mono",
    name: "Geist Mono",
    description: "The default code face: even spacing with a short x-height.",
    family: "Geist Mono",
    kind: "code",
    targets: ["code"],
    bundled: true,
  },
  {
    id: "jetbrains-mono",
    name: "JetBrains Mono",
    description: "Tall x-height and wide punctuation for long code reading.",
    family: "JetBrains Mono Variable",
    kind: "code",
    targets: ["code"],
    bundled: true,
  },
  {
    id: "sf-mono",
    name: "SF Mono",
    description: "macOS's own monospace face, sized for the system UI.",
    family: "SF Mono",
    kind: "code",
    targets: ["code"],
    bundled: false,
  },
  {
    id: "menlo",
    name: "Menlo",
    description: "The dependable macOS fallback monospace.",
    family: "Menlo",
    kind: "code",
    targets: ["code"],
    bundled: false,
  },
];

export const FONT_KIND_LABELS: Record<AppFontKind, string> = {
  interface: "fonts_kindInterface",
  display: "fonts_kindDisplay",
  code: "fonts_kindCode",
};

export interface FontFilter {
  readonly query: string;
  readonly kind: AppFontKind | null;
}

export function filterFonts(fonts: readonly CatalogFont[], input: FontFilter): CatalogFont[] {
  const query = input.query.trim().toLowerCase();
  return fonts.filter((font) => {
    if (input.kind !== null && font.kind !== input.kind) return false;
    if (query.length === 0) return true;
    return (
      font.name.toLowerCase().includes(query) ||
      font.description.toLowerCase().includes(query) ||
      font.family.toLowerCase().includes(query)
    );
  });
}

function normalizeFontFamilyName(value: string | null): string {
  return value?.trim().replaceAll('"', "").replaceAll("'", "").toLowerCase() ?? "";
}

/** Compares family names the way CSS does: case and quotes do not distinguish them. */
export function sameFontFamily(left: string | null, right: string | null): boolean {
  const normalizedLeft = normalizeFontFamilyName(left);
  return normalizedLeft.length > 0 && normalizedLeft === normalizeFontFamilyName(right);
}

/** Whether the active theme pack already renders this face in `target` position. */
export function fontMatchesPack(font: CatalogFont, pack: ThemePack, target: AppFontTarget) {
  const packFamily = target === "ui" ? pack.theme.fonts.ui : pack.theme.fonts.code;
  return sameFontFamily(packFamily, font.family);
}
