// FILE: ComposerReplyQuoteCard.tsx
// Purpose: Render a whole-message reply quote as a composer banner (cancellable)
//   and as the read-only echo shown above a sent user bubble.
// Layer: Chat composer and transcript presentation

import { ReplyIcon, XIcon } from "~/lib/icons";
import { useTranslation } from "~/i18n";
import { type ComposerReplyQuoteDraft } from "../../lib/replyQuote";

interface ReplyQuoteCardProps {
  quote: ComposerReplyQuoteDraft;
  onRemove?: (() => void) | undefined;
}

function ReplyQuoteCard({ quote, onRemove }: ReplyQuoteCardProps) {
  const { t } = useTranslation();
  const snippet = quote.text.replace(/\s+/g, " ").trim();

  return (
    <div className="flex min-w-0 items-start gap-2 rounded-lg border border-[color:var(--color-border-light)] bg-[var(--color-background-elevated-secondary)] px-2.5 py-1.5">
      <ReplyIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="text-ui-sm font-medium text-muted-foreground">
          {t("chat:replyToMessage")}
        </div>
        <div className="line-clamp-2 text-ui-sm break-words text-foreground" title={quote.text}>
          {snippet}
        </div>
      </div>
      {onRemove ? (
        <button
          type="button"
          aria-label={t("chat:cancelReply")}
          onClick={onRemove}
          className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:text-foreground"
        >
          <XIcon className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

export interface ComposerReplyQuoteCardProps {
  quote: ComposerReplyQuoteDraft;
  onRemove: () => void;
}

export function ComposerReplyQuoteCard({ quote, onRemove }: ComposerReplyQuoteCardProps) {
  return <ReplyQuoteCard quote={quote} onRemove={onRemove} />;
}

export interface UserMessageReplyQuoteCardProps {
  quote: ComposerReplyQuoteDraft;
}

export function UserMessageReplyQuoteCard({ quote }: UserMessageReplyQuoteCardProps) {
  return <ReplyQuoteCard quote={quote} />;
}
