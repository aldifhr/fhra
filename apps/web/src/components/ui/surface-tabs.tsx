// FILE: surface-tabs.tsx
// Purpose: Underlined tab strip shared by full-width surfaces (Apps) so surface-level
//          tabs keep one visual, keyboard, and screen-reader behavior.
// Layer: UI primitive
// Exports: SurfaceTabBar, SurfaceTab

import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { motion } from "framer-motion";

import { MOTION_TRANSITION } from "~/lib/motion";
import { cn } from "~/lib/utils";
import { COARSE_HIT_AREA_CLASS_NAME, FOCUS_RING_CLASS_NAME } from "~/touchTargetStyles";

export type SurfaceTab<T extends string> = {
  id: T;
  label: string;
  /** Optional trailing hint (for example a count) shown in muted text. */
  hint?: ReactNode;
};

/**
 * Underlined tab strip with roving focus: Arrow keys, Home, and End move between tabs,
 * and only the selected tab is in the Tab order. The controlled panel should render
 * `role="tabpanel"` with `id={panelId}` and `aria-labelledby={`${panelId}-tab-${active}`}`.
 */
export function SurfaceTabBar<T extends string>({
  label,
  tabs,
  active,
  onSelect,
  panelId,
}: {
  label: string;
  tabs: readonly SurfaceTab<T>[];
  active: T;
  onSelect: (id: T) => void;
  /** Links every tab to its panel with `aria-controls` and deterministic tab ids. */
  panelId?: string;
}) {
  const fallbackId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const tabId = (id: T) => `${panelId ?? fallbackId}-tab-${id}`;
  const indicatorLayoutId = `${fallbackId}-active-tab`;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const currentIndex = tabs.findIndex((tab) => tab.id === active);
    if (currentIndex < 0) return;
    let nextIndex: number | null = null;
    switch (event.key) {
      case "ArrowRight":
        nextIndex = (currentIndex + 1) % tabs.length;
        break;
      case "ArrowLeft":
        nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
        break;
      case "Home":
        nextIndex = 0;
        break;
      case "End":
        nextIndex = tabs.length - 1;
        break;
      default:
        return;
    }
    const next = tabs[nextIndex];
    if (!next) return;
    event.preventDefault();
    onSelect(next.id);
    requestAnimationFrame(() => {
      const buttons = listRef.current?.querySelectorAll<HTMLElement>('[role="tab"]');
      buttons?.item(nextIndex ?? 0).focus();
    });
  };

  return (
    <div
      ref={listRef}
      className="flex items-end gap-3 border-b border-border"
      role="tablist"
      aria-label={label}
      onKeyDown={handleKeyDown}
    >
      {tabs.map((tab) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={tabId(tab.id)}
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            className={cn(
              "relative inline-flex h-10 items-center gap-1.5 rounded-t-sm border-b-2 border-transparent px-1 text-ui-lg font-medium transition-colors",
              FOCUS_RING_CLASS_NAME,
              COARSE_HIT_AREA_CLASS_NAME,
              selected ? "text-foreground" : "text-muted-foreground hover:text-muted-foreground",
            )}
            onClick={() => onSelect(tab.id)}
          >
            {selected ? (
              <motion.span
                aria-hidden
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-foreground"
                layoutId={indicatorLayoutId}
                transition={MOTION_TRANSITION}
              />
            ) : null}
            {tab.label}
            {tab.hint === undefined ? null : (
              <span className="text-ui-xs font-normal text-muted-foreground">{tab.hint}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
