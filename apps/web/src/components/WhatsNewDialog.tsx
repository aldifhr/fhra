// FILE: WhatsNewDialog.tsx
// Purpose: Render the one-time "What's new" release-notes dialog shown after
// an update. Shows the curated feature cards for the installed release.
// Open/close state and the underlying data are owned by `useWhatsNew`; this
// component is pure presentation.
// Layer: Chat shell overlay (mounted once from the root route).

import { FhraLogo } from "@fhra/profile-ui/logo";

import { FeatureSection } from "../whatsNew/FeatureSection";
import type { WhatsNewEntry } from "../whatsNew/logic";
import { Button } from "./ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "./ui/dialog";
import { useTranslation } from "~/i18n";

export interface WhatsNewDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /**
   * The entry matching the installed build. `null` means "nothing to show" —
   * the hook only flips `open=true` when we have an entry, so normally this is
   * non-null while the dialog is visible. We still guard against the null
   * case to keep the UI tolerant of mid-transition re-renders.
   */
  readonly currentEntry: WhatsNewEntry | null;
  readonly currentVersion: string;
}

export default function WhatsNewDialog({
  open,
  onOpenChange,
  currentEntry,
  currentVersion,
}: WhatsNewDialogProps) {
  // Guard against a race where the hook has already reset but base-ui is
  // still transitioning — rendering an empty card would briefly flash a
  // confusing empty state.
  if (!currentEntry) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogPopup className="max-w-md" />
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-lg gap-0 p-0" showCloseButton={false}>
        <WhatsNewDialogContent
          currentEntry={currentEntry}
          currentVersion={currentVersion}
          onOpenChange={onOpenChange}
        />
      </DialogPopup>
    </Dialog>
  );
}

function WhatsNewDialogContent({
  currentEntry,
  currentVersion,
  onOpenChange,
}: {
  readonly currentEntry: WhatsNewEntry;
  readonly currentVersion: string;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();

  return (
    <>
      <DialogHeader className="gap-1 p-4 pr-12">
        <CurrentHeader entry={currentEntry} currentVersion={currentVersion} />
      </DialogHeader>

      <DialogPanel className="max-h-[min(62vh,520px)] px-4 py-3">
        <div className="flex flex-col gap-8 py-1">
          {currentEntry.features.map((feature) => (
            <FeatureSection key={feature.id} feature={feature} />
          ))}
        </div>
      </DialogPanel>

      <DialogFooter>
        <Button size="sm" onClick={() => onOpenChange(false)}>
          {t("common:whatsNew_gotIt")}
        </Button>
      </DialogFooter>
    </>
  );
}

function CurrentHeader({
  entry,
  currentVersion,
}: {
  readonly entry: WhatsNewEntry;
  readonly currentVersion: string;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex items-center gap-3">
      <FhraLogo aria-hidden className="size-8 shrink-0 text-foreground" />
      <div className="flex min-w-0 flex-col">
        <DialogTitle className="text-base">{t("common:whatSNew")}</DialogTitle>
        <DialogDescription className="text-ui leading-snug">
          {t("common:v")}
          {currentVersion}
          <span aria-hidden="true"> · </span>
          {entry.date}
        </DialogDescription>
      </div>
    </div>
  );
}
