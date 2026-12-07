// FILE: HubBotTemplateDialog.tsx
// Purpose: Pick a preset bot team for a Hub from the Hubs panel. Applying a
//          template replaces the Hub's bots and keeps its coordinator.
// Layer: Chat panel UI dialog
// Exports: HubBotTemplateDialog
// Depends on: the bot template contracts and the shared dialog primitives.

import { HUB_BOT_TEMPLATES, type HubBotTemplate, type HubRole } from "@fhra/contracts";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { useTranslation } from "~/i18n";

import { hubBotRoles } from "./hubBots.logic";

export interface HubBotTemplateDialogProps {
  readonly open: boolean;
  /** The Hub's current bots, so the dialog can say what a template replaces. */
  readonly bots: readonly HubRole[];
  readonly onOpenChange: (open: boolean) => void;
  /** Resolves the message to show next to the list, or `null` once saved. */
  readonly onApply: (template: HubBotTemplate) => Promise<string | null>;
}

export function HubBotTemplateDialog(props: HubBotTemplateDialogProps) {
  const { t } = useTranslation();

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("workspace:botTemplates")}</DialogTitle>
          <DialogDescription>{t("workspace:botTemplatesDescription")}</DialogDescription>
        </DialogHeader>
        {/* DialogPopup unmounts its children after the close transition, so each
            open starts from a clean, unbusy list. */}
        <HubBotTemplateList
          bots={props.bots}
          onOpenChange={props.onOpenChange}
          onApply={props.onApply}
        />
      </DialogPopup>
    </Dialog>
  );
}

// Template rows read like list entries, not primary actions: a plain row button
// lets its three stacked lines size the height. `Button` fixes every row to a
// toolbar height, so taller rows stack their lines on top of each other.
const TEMPLATE_BUTTON_CLASS =
  "flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-2 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:pointer-events-none disabled:opacity-64";

function HubBotTemplateList(props: {
  readonly bots: readonly HubRole[];
  readonly onOpenChange: (open: boolean) => void;
  readonly onApply: (template: HubBotTemplate) => Promise<string | null>;
}) {
  const { t } = useTranslation();

  const [busyTemplateId, setBusyTemplateId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const replaces = props.bots.length > 0;

  const apply = async (template: HubBotTemplate) => {
    setBusyTemplateId(template.id);
    try {
      const message = await props.onApply(template);
      setError(message);
      if (message === null) props.onOpenChange(false);
    } finally {
      setBusyTemplateId(null);
    }
  };

  return (
    <>
      <div className="flex flex-col gap-2 px-4 pb-1">
        <ul className="flex flex-col gap-0.5 rounded-xl border border-[color:var(--color-border)] p-1">
          {HUB_BOT_TEMPLATES.map((template) => {
            const names = hubBotRoles(template.bots).map((bot) => bot.label);
            return (
              <li key={template.id}>
                <button
                  type="button"
                  disabled={busyTemplateId !== null}
                  className={TEMPLATE_BUTTON_CLASS}
                  onClick={() => void apply(template)}
                >
                  <span className="flex w-full items-baseline justify-between gap-2">
                    <span className="text-ui font-medium text-foreground">{template.label}</span>
                    <span className="shrink-0 text-ui-sm tabular-nums text-muted-foreground">
                      {t("workspace:botTemplateCount", { value0: names.length })}
                    </span>
                  </span>
                  <span className="text-ui-sm text-muted-foreground">{template.description}</span>
                  <span className="text-ui-xs text-muted-foreground">{names.join(", ")}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {replaces ? (
          <p className="text-ui-sm text-muted-foreground">
            {t("workspace:botTemplatesReplace", { value0: props.bots.length })}
          </p>
        ) : null}
        {error ? (
          <p className="text-ui-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          disabled={busyTemplateId !== null}
          onClick={() => props.onOpenChange(false)}
        >
          {t("common:form_cancel")}
        </Button>
      </DialogFooter>
    </>
  );
}
