// FILE: HubBotDialog.tsx
// Purpose: Create or edit one Hub bot from the Hubs panel — its name, what it
//          does, the model its tasks run on, and whether it only reviews.
// Layer: Chat panel UI dialog
// Exports: HubBotDialog
// Depends on: the bot draft helpers, the shared group model row, and the Hub
//             settings character-count textarea.

import type { HubRole, ModelSelection } from "@fhra/contracts";
import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  dialogFieldLabelClassName,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Switch } from "~/components/ui/switch";
import { useTranslation } from "~/i18n";
import { cn } from "~/lib/utils";

import { CharacterCountTextarea } from "../group/CharacterCountTextarea";
import { GroupModelRow } from "../group/GroupModelEffortRow";
import {
  HUB_BOT_INSTRUCTIONS_MAX_CHARS,
  HUB_BOT_NAME_MAX_CHARS,
  resolveHubBotDraft,
  type HubBotDraft,
} from "./hubBots.logic";

export interface HubBotDialogProps {
  readonly open: boolean;
  readonly mode: "create" | "edit";
  /** The bot being edited; `null` while creating one. */
  readonly bot: HubRole | null;
  /** The model a bot without its own pin runs on — the dialog's starting model. */
  readonly defaultModelSelection: ModelSelection;
  readonly projectCwd: string;
  readonly onOpenChange: (open: boolean) => void;
  /** Resolves the message to show next to the form, or `null` once saved. */
  readonly onSave: (draft: HubBotDraft) => Promise<string | null>;
  /** Resolves the message to show, or `null` once removed. */
  readonly onRemove?: (() => Promise<string | null>) | undefined;
}

export function HubBotDialog(props: HubBotDialogProps) {
  const { t } = useTranslation();
  const { bot, mode } = props;

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {mode === "create"
              ? t("workspace:createBot")
              : t("workspace:editBot", { value0: bot?.label ?? "" })}
          </DialogTitle>
          <DialogDescription>{t("workspace:botsDescription")}</DialogDescription>
        </DialogHeader>
        {/* DialogPopup unmounts its children after the close transition, so each
            open seeds the draft from the bot it edits without a reset effect. */}
        <HubBotForm
          key={bot?.id ?? "new-bot"}
          bot={bot}
          mode={mode}
          defaultModelSelection={props.defaultModelSelection}
          projectCwd={props.projectCwd}
          onOpenChange={props.onOpenChange}
          onSave={props.onSave}
          onRemove={props.onRemove}
        />
      </DialogPopup>
    </Dialog>
  );
}

function HubBotForm(props: {
  readonly bot: HubRole | null;
  readonly mode: "create" | "edit";
  readonly defaultModelSelection: ModelSelection;
  readonly projectCwd: string;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSave: (draft: HubBotDraft) => Promise<string | null>;
  readonly onRemove?: (() => Promise<string | null>) | undefined;
}) {
  const { t } = useTranslation();
  const { bot, defaultModelSelection } = props;

  const [draft, setDraft] = useState<HubBotDraft>(() =>
    bot
      ? resolveHubBotDraft({ bot, defaultModelSelection })
      : { name: "", instructions: "", modelSelection: defaultModelSelection, readOnly: false },
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const name = draft.name.trim();

  const run = async (work: () => Promise<string | null>) => {
    setBusy(true);
    try {
      setError(await work());
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="flex flex-col gap-3 px-4 pb-1">
        <div className="space-y-1.5">
          <label className={dialogFieldLabelClassName} htmlFor="hub-bot-name">
            {t("workspace:botName")}
          </label>
          <Input
            id="hub-bot-name"
            value={draft.name}
            maxLength={HUB_BOT_NAME_MAX_CHARS}
            placeholder={t("workspace:botNamePlaceholder")}
            onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
          />
        </div>
        <div className="space-y-1.5">
          <span className={dialogFieldLabelClassName}>{t("workspace:botInstructions")}</span>
          <CharacterCountTextarea
            value={draft.instructions}
            maxChars={HUB_BOT_INSTRUCTIONS_MAX_CHARS}
            helper={t("workspace:botInstructionsHelp")}
            placeholder={t("workspace:botInstructionsPlaceholder")}
            aria-label={
              name.length > 0
                ? t("workspace:botInstructionsFor", { value0: name })
                : t("workspace:botInstructions")
            }
            onChange={(event) =>
              setDraft((current) => ({ ...current, instructions: event.target.value }))
            }
          />
        </div>
        <GroupModelRow
          title={t("workspace:botModel")}
          description={t("workspace:botModelDescription")}
          selection={draft.modelSelection}
          defaultSelection={defaultModelSelection}
          projectCwd={props.projectCwd}
          onChange={(modelSelection) => setDraft((current) => ({ ...current, modelSelection }))}
        />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className={cn(dialogFieldLabelClassName, "text-foreground")}>
              {t("workspace:botReadOnly")}
            </p>
            <p className="text-ui-sm text-muted-foreground">{t("workspace:botReadOnlyHelp")}</p>
          </div>
          <Switch
            checked={draft.readOnly}
            aria-label={t("workspace:botReadOnly")}
            onCheckedChange={(checked) =>
              setDraft((current) => ({ ...current, readOnly: checked === true }))
            }
          />
        </div>
        {error ? (
          <p className="text-ui-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        {props.onRemove ? (
          <Button
            type="button"
            variant="ghost"
            className="mr-auto text-destructive"
            disabled={busy}
            onClick={() => {
              const remove = props.onRemove;
              if (!remove) return;
              void run(remove);
            }}
          >
            {t("workspace:removeBot")}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => props.onOpenChange(false)}
        >
          {t("common:form_cancel")}
        </Button>
        <Button
          type="button"
          disabled={busy || name.length === 0}
          onClick={() => void run(() => props.onSave(draft))}
        >
          {t("workspace:saveBot")}
        </Button>
      </DialogFooter>
    </>
  );
}
