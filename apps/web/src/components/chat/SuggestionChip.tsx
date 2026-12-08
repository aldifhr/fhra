// FILE: SuggestionChip.tsx
// Purpose: One tappable prompt suggestion: the shared chip that coordinator hints and the
//          blank-chat landing both use.
// Layer: Chat presentation

import type { ReactNode } from "react";

export function SuggestionChip({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="rounded-sm border border-border px-2.5 py-1 text-ui text-foreground transition-colors hover:border-foreground/40 hover:bg-foreground/5"
      onClick={onClick}
    >
      {children}
    </button>
  );
}
