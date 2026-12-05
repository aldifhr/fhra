// FILE: PullRequestDockPane.tsx
// Purpose: Adapter from a right-dock "pullRequest" pane to the detail panel — the single place
//          that validates the pane's identity fields, builds the PullRequestDetailInput, and
//          keys the panel so switching pull requests remounts it. The chat thread dock's pull
//          request pane (the inbox route shows the panel inline instead).
// Layer: Pull request presentation
// Exports: PullRequestDockPane

import type { RightDockPane } from "~/rightDockStore.logic";

import { PanelStateMessage } from "~/components/chat/PanelStateMessage";
import {
  pullRequestDetailInputFromPane,
  pullRequestDetailInputKey,
} from "./pullRequestDetail.logic";
import { PullRequestDetailPanel } from "./PullRequestDetailPanel";
import { useTranslation } from "~/i18n";

export function PullRequestDockPane({
  pane,
  onClose,
  onSelectPullRequest,
  pollingEnabled: pollingEnabledProp,
}: {
  pane: RightDockPane;
  onClose?: (() => void) | undefined;
  onSelectPullRequest?: ((number: number) => void) | undefined;
  pollingEnabled?: boolean;
}) {
  const { t } = useTranslation();

  const pollingEnabled = pollingEnabledProp ?? true;
  const input = pullRequestDetailInputFromPane(pane);
  if (!input) {
    return <PanelStateMessage>{t("git:selectAPullRequestToOpenItHere")}</PanelStateMessage>;
  }
  return (
    <PullRequestDetailPanel
      key={pullRequestDetailInputKey(input)}
      input={input}
      initialTab={pane.pullRequestInitialTab ?? "summary"}
      pollingEnabled={pollingEnabled}
      {...(onClose ? { onClose } : {})}
      {...(onSelectPullRequest ? { onSelectPullRequest } : {})}
    />
  );
}

export default PullRequestDockPane;
