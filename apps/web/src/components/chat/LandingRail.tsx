// FILE: LandingRail.tsx
// Purpose: The narrow right-hand rail of a landing sheet: one column of labelled blocks
//          beside the work, shared by Home and a project page. The rail is a summary, so
//          its numbers carry the size and its labels stay quiet.
// Layer: Chat presentation
// Depends on: the shared section label.

import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { LANDING_SECTION_LABEL_CLASS_NAME } from "./landingChrome";

// Every tally shares this column, so the labels stay on one line.
const STAT_NUMBER_CLASS_NAME = "w-5 shrink-0 text-right text-ui-lg leading-none tabular-nums";

export function LandingRail({ children }: { children: ReactNode }) {
  return (
    <aside className="flex flex-col border-t border-border/60 @[38rem]/landing:border-t-0 @[38rem]/landing:border-l">
      {children}
    </aside>
  );
}

export function LandingRailSection({
  id,
  label,
  children,
}: {
  /** The heading's id, which names the section: the page holds each one once. */
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      // The first section's label sits level with the list's: the rail starts where the
      // work's own sections start, not a line below them.
      className="flex flex-col gap-2 border-t border-border/60 px-4 py-4 first:border-t-0 first:pt-3"
    >
      <h3 id={id} className={LANDING_SECTION_LABEL_CLASS_NAME}>
        {label}
      </h3>
      {children}
    </section>
  );
}

export function LandingRailStat({
  value,
  label,
  ink = "text-foreground",
}: {
  value: number;
  /** The row's label: a count's name, or the name over the detail that qualifies it. */
  label: ReactNode;
  /** The number's ink when the tally has something to say; a zero stays quiet. */
  ink?: string | undefined;
}) {
  // Nothing waits behind a zero: the row holds back rather than competing with real work.
  const quiet = value === 0;
  return (
    <div className="flex items-baseline gap-2.5">
      <span className={cn(STAT_NUMBER_CLASS_NAME, quiet ? "text-muted-foreground/40" : ink)}>
        {value}
      </span>
      <span
        className={cn(
          "flex min-w-0 flex-col gap-0.5 text-ui-xs leading-tight",
          quiet ? "text-muted-foreground/50" : "text-muted-foreground",
        )}
      >
        {label}
      </span>
    </div>
  );
}
