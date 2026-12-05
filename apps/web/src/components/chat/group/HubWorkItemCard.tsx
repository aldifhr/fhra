import type { HubWorkItem, ThreadId } from "@fhra/contracts";
import { DisclosureRegion } from "~/components/ui/DisclosureRegion";
import { DisclosureChevron } from "~/components/ui/DisclosureChevron";
import { IconButton } from "~/components/ui/icon-button";
import { Button } from "~/components/ui/button";
import { useState } from "react";
import { TaskProgressSteps } from "../TaskProgressSteps";
import { InlineVisual } from "../InlineVisual";
import { toastManager } from "../../ui/toast";
import { sendHubWorkerChoice } from "./sendHubWorkerChoice";
import { useTranslation } from "~/i18n";

const STATE_LABELS: Record<HubWorkItem["state"], string> = {
  queued: "Queued",
  starting: "Starting",
  working: "Working",
  waiting: "Waiting on you",
  idle: "Idle",
  completed: "Completed",
  failed: "Failed",
  cancelled: "Cancelled",
};

export function HubWorkItemCard({
  item,
  onOpenThread,
}: {
  item: HubWorkItem;
  onOpenThread?: ((threadId: ThreadId) => void) | undefined;
}) {
  const { t } = useTranslation();

  const [expanded, setExpanded] = useState(true);
  const workerThreadId = item.workerThreadId;
  // A cancelled task's slot is released and cannot be re-admitted; options stay
  // readable but are no longer a live choice.
  const canSendChoice = item.state !== "cancelled";
  const hasDetails = Boolean(
    item.progress?.steps.length ||
    item.progress?.summary ||
    item.resultSummary ||
    (workerThreadId && item.visuals?.length),
  );
  return (
    <article
      className="rounded-xl border border-border bg-card/50 px-3 py-2"
      aria-label={t("workspace:work", { value0: item.title })}
    >
      <div className="flex items-center gap-2">
        {hasDetails ? (
          <IconButton
            className="flex size-5 shrink-0 items-center justify-center text-muted-foreground"
            onClick={() => setExpanded(!expanded)}
            label={t("workspace:progressFor", {
              value0: expanded ? t("chat:hide") : t("chat:show"),
              value1: item.title,
            })}
            aria-expanded={expanded}
          >
            <DisclosureChevron open={expanded} className="size-3" />
          </IconButton>
        ) : null}
        {workerThreadId && onOpenThread ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-auto min-w-0 flex-1 justify-start truncate p-0 text-left text-ui font-medium hover:bg-transparent hover:underline"
            onClick={() => onOpenThread(workerThreadId)}
          >
            {item.title}
          </Button>
        ) : (
          <p className="min-w-0 flex-1 truncate text-ui font-medium">{item.title}</p>
        )}
        {(item.roleLabel ?? item.roleId) ? (
          <span className="shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 text-ui-xs text-muted-foreground">
            {item.roleLabel ?? item.roleId}
          </span>
        ) : null}
        <span className="shrink-0 text-ui-xs text-muted-foreground">
          {STATE_LABELS[item.state]}
        </span>
      </div>
      {item.state === "queued" && item.queueReason ? (
        <p className="mt-1 text-ui-sm text-muted-foreground">{item.queueReason}</p>
      ) : null}
      <DisclosureRegion open={hasDetails && expanded}>
        {item.progress?.summary ? (
          <p className="mt-2 text-ui-sm text-muted-foreground">{item.progress.summary}</p>
        ) : null}
        {item.progress?.steps.length ? (
          <TaskProgressSteps steps={item.progress.steps} className="mt-1" />
        ) : null}
        {workerThreadId && item.visuals?.length ? (
          <div className="mt-2 flex flex-col gap-2">
            {item.visuals.map((visual) => (
              <InlineVisual
                key={visual.visualId}
                threadId={workerThreadId}
                visual={visual}
                actions={{
                  cwd: undefined,
                  onSendChoice: canSendChoice
                    ? (message) => {
                        void sendHubWorkerChoice(workerThreadId, message).catch(
                          (error: unknown) => {
                            toastManager.add({
                              type: "error",
                              title: t("workspace:couldnTSendYourAnswer"),
                              description:
                                error instanceof Error
                                  ? error.message
                                  : t("workspace:tryAgainFromTheThread"),
                            });
                          },
                        );
                      }
                    : undefined,
                }}
              />
            ))}
          </div>
        ) : null}
        {item.resultSummary ? (
          <p className="mt-2 whitespace-pre-wrap text-ui">{item.resultSummary}</p>
        ) : null}
      </DisclosureRegion>
    </article>
  );
}

export function HubWorkItemCards({
  items,
  onOpenThread,
}: {
  items: readonly HubWorkItem[];
  onOpenThread?: ((threadId: ThreadId) => void) | undefined;
}) {
  return (
    <div className="flex flex-col gap-2">
      {items.map((item) => (
        <HubWorkItemCard key={item.id} item={item} onOpenThread={onOpenThread} />
      ))}
    </div>
  );
}
