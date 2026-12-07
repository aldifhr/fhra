// FILE: SidebarHeaderNavigationControls.tsx
// Purpose: Single source for the leading chrome cluster (sidebar toggle + route arrows).
// Layer: Shared web shell chrome
// Depends on: Sidebar state plus AppNavigationButtons

import { DESKTOP_TOP_BAR_TRAFFIC_LIGHT_GUTTER_CSS_VAR } from "@fhra/shared/desktopChrome";
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";

import {
  DESKTOP_TOP_BAR_TRAFFIC_LIGHT_GUTTER_CLASS,
  RAIL_LAYOUT_TOP_BAR_CLASS,
} from "~/hooks/useDesktopTopBarGutter";
import { isDesktopPresentation } from "~/lib/hosts/workspacePresentation";
import { AppNavigationButtons } from "./AppNavigationButtons";
import { ChevronLeftIcon } from "~/lib/icons";
import {
  SIDEBAR_OFFCANVAS_MOTION_CLASS,
  SidebarTrigger,
  useOptionalSidebar,
  useSidebar,
} from "./ui/sidebar";
import { cn, getNavigatorPlatform, isLinuxPlatform } from "~/lib/utils";
import { useTranslation } from "~/i18n";

const LEADING_CONTROLS_CLASS = "flex shrink-0 items-center gap-0.5";

type LeadingControlsReveal = {
  /** True while the pointer is over the panel strip or the docked cluster itself. */
  revealed: boolean;
  setPanelChromeHovered: (hovered: boolean) => void;
};

// Hosts without a dock (phones, non-shell surfaces) keep the cluster fully visible.
const ALWAYS_REVEALED: LeadingControlsReveal = {
  revealed: true,
  setPanelChromeHovered: () => {},
};

const LeadingControlsRevealContext = createContext<LeadingControlsReveal | null>(null);

/** Panel chrome wraps in this so hovering it reveals the docked sidebar toggle. */
export function LeadingControlsHoverRegion({ children, ...props }: ComponentProps<"div">) {
  const { setPanelChromeHovered } = useContext(LeadingControlsRevealContext) ?? ALWAYS_REVEALED;

  return (
    <div
      {...props}
      onPointerEnter={() => setPanelChromeHovered(true)}
      onPointerLeave={() => setPanelChromeHovered(false)}
    >
      {children}
    </div>
  );
}

/**
 * The leading chrome cluster: the sidebar toggle followed by the route nav arrows.
 *
 * Keeping it in ONE component is what keeps every place it shows visually identical:
 * same trigger tone, icon size, and gap. The wrapper layout (hidden/md:flex, ml-auto, …)
 * varies per host, so it is passed in via `className`; the inner controls stay constant.
 *
 * While the panel is open the dock paints this cluster over an otherwise quiet strip, so
 * the toggle waits for the strip to be hovered or focused; the arrows stay put (they are
 * the only visible thing there). A collapsed panel always shows the toggle: it is the
 * affordance that brings the panel back.
 */
export function SidebarLeadingControls({ className }: { className?: string }) {
  const { t } = useTranslation();
  const sidebar = useOptionalSidebar();
  const reveal = useContext(LeadingControlsRevealContext) ?? ALWAYS_REVEALED;
  const toggleWaitsForHover = (sidebar?.open ?? false) && !sidebar?.isMobile && !reveal.revealed;

  return (
    <div className={cn(LEADING_CONTROLS_CLASS, className)}>
      <SidebarTrigger
        className={cn(
          "size-7 shrink-0 text-[var(--color-text-foreground-tertiary)] transition-opacity hover:text-foreground focus-visible:opacity-100 motion-reduce:transition-none",
          toggleWaitsForHover ? "opacity-0" : "opacity-100",
        )}
        aria-label={t("workspace:sidebar_toggleThreadSidebar")}
      />
      <AppNavigationButtons className="ms-0" />
    </div>
  );
}

// A route top bar eases its leading padding along with the panel (see `.app-top-bar` in
// index.css), so a box measured as the toggle lands is still short of where it settles.
function pendingLeadingPaddingShift(anchor: HTMLElement, boundary: HTMLElement): number {
  let shift = 0;
  for (
    let element = anchor.parentElement;
    element && element !== boundary;
    element = element.parentElement
  ) {
    for (const animation of element.getAnimations?.() ?? []) {
      if (
        !(animation instanceof CSSTransition) ||
        animation.transitionProperty !== "padding-left" ||
        !(animation.effect instanceof KeyframeEffect)
      ) {
        continue;
      }
      const settled = Number.parseFloat(
        String(animation.effect.getKeyframes().at(-1)?.paddingLeft),
      );
      const current = Number.parseFloat(getComputedStyle(element).paddingLeft);
      if (Number.isFinite(settled) && Number.isFinite(current)) {
        shift += settled - current;
      }
    }
  }
  return shift;
}

type RegisterLeadingControlsAnchor = (element: HTMLElement) => () => void;

const LeadingControlsDockContext = createContext<RegisterLeadingControlsAnchor | null>(null);

/**
 * Desktop shell owner of the cluster. The strip over the open panel and the route header
 * of a collapsed one each reserve the cluster's box with a {@link SidebarLeadingControlsSlot};
 * the dock paints the one real cluster over whichever box is mounted. Toggling the panel
 * therefore never remounts the buttons, and they do not ride the route column's slide:
 * the dock targets the box's settled position, not the one it has mid-transition.
 *
 * `routeColumn` is the element that slides with the panel, and `railSlot` the fixed rail
 * whose right edge is where that column settles once the panel is collapsed.
 */
export function SidebarLeadingControlsDock({
  routeColumn,
  railSlot,
  children,
}: {
  routeColumn: HTMLElement | null;
  railSlot: HTMLElement | null;
  children: ReactNode;
}) {
  const { isMobile } = useSidebar();
  const anchors = useRef(new Set<HTMLElement>());
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [position, setPosition] = useState<{ x: number; y: number; animate: boolean } | null>(null);
  // Two hover sources that must not cancel each other: the strip (a DOM sibling the dock
  // paints over) and the painted cluster itself, so aiming at the revealed toggle keeps it out.
  const [panelChromeHovered, setPanelChromeHovered] = useState(false);
  const [dockHovered, setDockHovered] = useState(false);
  const revealValue = useMemo(
    () => ({ revealed: panelChromeHovered || dockHovered, setPanelChromeHovered }),
    [dockHovered, panelChromeHovered],
  );
  const registerAnchor = useCallback<RegisterLeadingControlsAnchor>((element) => {
    const selectLeadingAnchor = () => {
      // Split panes reserve several boxes; shell chrome belongs to the first header.
      let leading: HTMLElement | null = null;
      for (const candidate of anchors.current) {
        if (
          !leading ||
          candidate.compareDocumentPosition(leading) & Node.DOCUMENT_POSITION_FOLLOWING
        ) {
          leading = candidate;
        }
      }
      setAnchor(leading);
    };
    anchors.current.add(element);
    selectLeadingAnchor();
    return () => {
      anchors.current.delete(element);
      selectLeadingAnchor();
    };
  }, []);

  useLayoutEffect(() => {
    if (!anchor) {
      setPosition(null);
      return;
    }
    const measure = () => {
      const rect = anchor.getBoundingClientRect();
      const x =
        routeColumn && railSlot && routeColumn.contains(anchor)
          ? rect.left -
            routeColumn.getBoundingClientRect().left +
            railSlot.getBoundingClientRect().right +
            pendingLeadingPaddingShift(anchor, routeColumn)
          : rect.left;
      const y = rect.top;
      setPosition((current) =>
        current && current.x === x && current.y === y ? current : { x, y, animate: !!current },
      );
    };
    measure();
    window.addEventListener("resize", measure);

    // The GNOME IPC reply can move the anchor through padding alone. The header class
    // and root gutter width are written separately, so either can change the offset.
    const topBar =
      isDesktopPresentation && isLinuxPlatform(getNavigatorPlatform())
        ? anchor.closest(`.${RAIL_LAYOUT_TOP_BAR_CLASS}`)
        : null;
    let gutterObserver: MutationObserver | undefined;
    if (topBar) {
      const root = document.documentElement;
      const readGutter = () =>
        topBar.classList.contains(DESKTOP_TOP_BAR_TRAFFIC_LIGHT_GUTTER_CLASS)
          ? root.style.getPropertyValue(DESKTOP_TOP_BAR_TRAFFIC_LIGHT_GUTTER_CSS_VAR)
          : null;
      let gutter = readGutter();
      gutterObserver = new MutationObserver(() => {
        const nextGutter = readGutter();
        if (nextGutter === gutter) return;
        gutter = nextGutter;
        measure();
      });
      gutterObserver.observe(topBar, { attributeFilter: ["class"] });
      gutterObserver.observe(root, { attributeFilter: ["style"] });
    }
    return () => {
      gutterObserver?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [anchor, railSlot, routeColumn]);

  // Phones keep the cluster inside the host header (the drawer floats over content).
  const contextValue = useMemo(
    () => (isMobile ? null : registerAnchor),
    [isMobile, registerAnchor],
  );

  return (
    <LeadingControlsRevealContext.Provider value={revealValue}>
      <LeadingControlsDockContext.Provider value={contextValue}>
        {/* Fixed painting must not put the leading controls after route content in tab order. */}
        {!isMobile && position ? (
          <div
            className={cn(
              "fixed top-0 left-0 z-30 font-system-ui [-webkit-app-region:no-drag]",
              // Where the two boxes differ (no traffic-light gutter), glide with the panel.
              position.animate &&
                cn(
                  "transition-transform motion-reduce:transition-none",
                  SIDEBAR_OFFCANVAS_MOTION_CLASS,
                ),
            )}
            style={{ transform: `translate3d(${position.x}px, ${position.y}px, 0)` }}
            onPointerEnter={() => setDockHovered(true)}
            onPointerLeave={() => setDockHovered(false)}
          >
            <SidebarLeadingControls />
          </div>
        ) : null}
        {children}
      </LeadingControlsDockContext.Provider>
    </LeadingControlsRevealContext.Provider>
  );
}

// Reserve the cluster's responsive footprint and exclude it while controls are shown.
// Electron applies drag rectangles in document order, after the earlier dock's no-drag box.
// An overflow-clipped inactive slot still has a border box, so it must not emit no-drag.
function SidebarLeadingControlsAnchor({
  register,
  active = true,
}: {
  register: RegisterLeadingControlsAnchor;
  active?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(
    () => (active && ref.current ? register(ref.current) : undefined),
    [active, register],
  );

  return (
    <div
      ref={ref}
      aria-hidden
      className={cn(LEADING_CONTROLS_CLASS, active && "[-webkit-app-region:no-drag]")}
    >
      <div className="size-7 shrink-0 sm:size-6" />
      {isDesktopPresentation ? (
        <div className="flex shrink-0 items-center gap-0.5">
          <div className="size-8 sm:size-7" />
          <div className="size-8 sm:size-7" />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Where a host places the cluster: a reserved box under a
 * {@link SidebarLeadingControlsDock}, the cluster itself anywhere else.
 */
export function SidebarLeadingControlsSlot() {
  const register = useContext(LeadingControlsDockContext);
  return register ? (
    <SidebarLeadingControlsAnchor register={register} />
  ) : (
    <SidebarLeadingControls />
  );
}

/**
 * Browser-only collapse affordance: a chevron chip straddling the panel's right seam at
 * mid-height. The panel carries no leading-controls slot in a browser, so this button owns
 * the toggle while the panel is open; collapsed, it unmounts and the dock paints the
 * cluster into the route header instead. It stays visible: the browser has no window strip
 * to keep quiet, so the seam is its home. Electron hosts keep the chrome-row slot unchanged.
 */
export function SidebarSeamCollapseToggle() {
  const { t } = useTranslation();
  const { isMobile, open, toggleSidebar } = useSidebar();

  if (isMobile || !open || isDesktopPresentation) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={toggleSidebar}
      aria-label={t("workspace:sidebar_toggleThreadSidebar")}
      className={cn(
        "absolute top-1/2 left-0 z-[26] flex size-6 -translate-x-1/2 -translate-y-1/2",
        "items-center justify-center rounded-full border border-border bg-background",
        "text-muted-foreground shadow-sm transition-colors hover:text-foreground",
        "motion-reduce:transition-none",
      )}
    >
      <ChevronLeftIcon aria-hidden className="size-4" />
    </button>
  );
}
/**
 * Host-header variant: only appears once the strip over the panel is gone (sidebar
 * collapsed, or mobile where the drawer floats over content).
 *
 * Under a {@link SidebarLeadingControlsDock} the reserved box stays mounted and opens along
 * the inline axis in step with the panel's slide, so the title next to it glides to its new
 * offset instead of jumping there on the toggle. `collapsedGapClassName` is the negative
 * end margin that cancels the host row's flex gap while the box is closed (a zero-width
 * flex item still takes a gap); `className` pads the open box.
 */
export function SidebarHeaderNavigationControls({
  className,
  collapsedGapClassName,
}: {
  className?: string;
  collapsedGapClassName?: string;
}) {
  const { isMobile, open } = useSidebar();
  const register = useContext(LeadingControlsDockContext);
  const shown = isMobile || !open;

  if (!register) {
    return shown ? <SidebarLeadingControls {...(className ? { className } : {})} /> : null;
  }

  return (
    <div
      aria-hidden
      className={cn(
        "grid shrink-0 transition-[grid-template-columns,margin] motion-reduce:transition-none",
        SIDEBAR_OFFCANVAS_MOTION_CLASS,
        shown ? "grid-cols-[1fr]" : cn("grid-cols-[0fr]", collapsedGapClassName),
      )}
    >
      <div className="min-w-0 overflow-hidden">
        <div className={cn("w-max", className)}>
          <SidebarLeadingControlsAnchor register={register} active={shown} />
        </div>
      </div>
    </div>
  );
}
