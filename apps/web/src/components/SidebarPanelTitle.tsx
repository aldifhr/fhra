// FILE: SidebarPanelTitle.tsx
// Purpose: Title row at the top of a sidebar panel ("Settings", "Automations"), aligned with
//          the thread surface picker's title so every panel opens on the same baseline.
// Layer: Sidebar UI primitive

import type { ReactNode } from "react";

/** Panel title type: display face at the title size (titles may use a fixed size). */
export const SIDEBAR_PANEL_TITLE_CLASS_NAME =
  "font-display min-w-0 truncate text-[17px] text-foreground";

/** The panel's title row box, shared by every sidebar panel.
 *  `pt-3.5` (14px) centers the 32px title pill on the rail's first item: the rail starts
 *  with 10px of padding and each button is 40px (see AppRail), so Home's center sits 30px
 *  from the rail's top. Both the chrome slot and the panel header clear the same window
 *  strip above it, so the 12px the 2px pill offset lacks holds in desktop and browser. */
export const SIDEBAR_PANEL_TITLE_ROW_CLASS_NAME =
  "flex items-center gap-1 pt-3.5 pb-0.5 pr-2.5 pl-1.5";

export function SidebarPanelTitle({
  title,
  as: Heading = "h2",
  children,
}: {
  title: string;
  /** "h1" where the panel title is the page's own title (a route with no other heading). */
  as?: "h1" | "h2";
  children?: ReactNode;
}) {
  return (
    <div className={SIDEBAR_PANEL_TITLE_ROW_CLASS_NAME}>
      <Heading className="flex h-8 min-w-0 items-center px-2.5">
        <span className={SIDEBAR_PANEL_TITLE_CLASS_NAME}>{title}</span>
      </Heading>
      {children ? <div className="ml-auto flex items-center gap-1.5">{children}</div> : null}
    </div>
  );
}
