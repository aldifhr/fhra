// FILE: SettingsDialog.tsx
// Purpose: Render the whole settings experience as a URL-free global modal. The open state
//          and section live in settingsDialogStore so opening settings never changes routes.
// Layer: Settings UI component
// Exports: SettingsDialog

import { useEffect, useRef } from "react";

import { useAppSettings } from "~/appSettings";
import { SettingsSidebarNav } from "~/components/SettingsSidebarNav";
import { SettingsComputerPicker } from "~/components/hosts/ComputerPicker";
import {
  AdvancedSettingsPanel,
  KeybindingsFileSettingsSection,
} from "~/components/settings/AdvancedSettingsPanel";
import { AccountsSettingsPanel } from "~/components/settings/accounts/AccountsSettingsPanel";
import { ComputerSettingsPanel } from "~/components/settings/ComputerSettingsPanel";
import {
  ArchivedSettingsPanel,
  WorktreesSettingsPanel,
} from "~/components/settings/ConversationStorageSettingsPanels";
import {
  AppSnapSettingsPanel,
  NotificationsSettingsPanel,
} from "~/components/settings/DesktopSettingsPanels";
import { ExternalMcpSettingsPanel } from "~/components/settings/ExternalMcpSettingsPanel";
import {
  KeyboardShortcutsResetButton,
  KeyboardShortcutsSettingsPanel,
} from "~/components/settings/KeyboardShortcutsSettingsPanel";
import { ModelsSettingsPanel } from "~/components/settings/ModelsSettingsPanel";
import { ProvidersSettingsPanel } from "~/components/settings/providers/ProvidersSettingsPanel";
import { UsageSettingsPanel } from "~/components/settings/UsageSettingsPanel";
import { AboutSettingsView } from "~/components/settings/views/AboutSettingsView";
import { AppearanceSettingsView } from "~/components/settings/views/AppearanceSettingsView";
import { ChatsSettingsView } from "~/components/settings/views/ChatsSettingsView";
import { GeneralSettingsView } from "~/components/settings/views/GeneralSettingsView";
import { LayoutSettingsView } from "~/components/settings/views/LayoutSettingsView";
import { PrivacySettingsView } from "~/components/settings/views/PrivacySettingsView";
import { UsageLimitSettingsSection } from "~/components/settings/views/UsageLimitSettingsSection";
import { WorktreeDefaultsSection } from "~/components/settings/views/WorktreeDefaultsSection";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogHeader,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";
import { useProviderStatusesForLocalConfig } from "~/hooks/useProviderStatusesForLocalConfig";
import { useSettingsRestoreDefaults } from "~/hooks/useSettingsRestoreDefaults";
import { useTranslation } from "~/i18n";
import { readWorkspaceFrame } from "~/lib/hosts/workspaceFrame";
import { ResetIcon } from "~/lib/icons";
import { summarizeProviderAccounts } from "~/lib/providerAccountSummary";
import { cn } from "~/lib/utils";
import { SETTINGS_NAV_ITEMS } from "~/settingsNavigation";
import { SETTINGS_PAGE_BACKGROUND_CLASS_NAME } from "~/settingsPanelStyles";
import { useSettingsDialogStore } from "~/settingsDialogStore";

export function SettingsDialog(props: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const isController = !readWorkspaceFrame();
  const activeSection = useSettingsDialogStore((state) => state.section);
  const settingsTarget = useSettingsDialogStore((state) => state.target);
  const settingsProviderTarget = useSettingsDialogStore((state) => state.provider);
  const settingsAccountTarget = useSettingsDialogStore((state) =>
    state.section === "accounts" ? state.account : null,
  );
  const selectSection = useSettingsDialogStore((state) => state.setSection);
  const openAccount = useSettingsDialogStore((state) => state.openAccount);
  const manageAccounts = useSettingsDialogStore((state) => state.manageAccounts);
  const activeSectionItem = SETTINGS_NAV_ITEMS.find((item) => item.id === activeSection)!;
  const contentScrollRef = useRef<HTMLDivElement>(null);

  const { settings, defaults, updateSettings, updateSettingsAndWait, resetSettings } =
    useAppSettings();
  const providerStatuses = useProviderStatusesForLocalConfig();
  const accountSummary = summarizeProviderAccounts(settings, providerStatuses);

  const { changedSettingLabels, restoreDefaults, resetEpoch } = useSettingsRestoreDefaults({
    settings,
    defaults,
    updateSettings,
    resetSettings,
  });

  const binding = { settings, defaults, updateSettings };

  // Opening or leaving an account shows its view from the top, like a new page.
  useEffect(() => {
    if (settingsTarget) return;
    contentScrollRef.current?.scrollTo({ top: 0 });
  }, [settingsAccountTarget, settingsTarget]);

  // Deep links and settings search targets resolve to stable DOM ids inside the modal.
  useEffect(() => {
    if (!settingsTarget) return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(settingsTarget);
      if (target && contentScrollRef.current?.contains(target)) {
        target.scrollIntoView({ block: "start", behavior: "smooth" });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeSection, settingsTarget]);

  const renderRouteOwnedPanel = () => {
    switch (activeSection) {
      case "general":
        return <GeneralSettingsView {...binding} />;
      case "appearance":
        return <AppearanceSettingsView {...binding} />;
      case "layout":
        return <LayoutSettingsView {...binding} />;
      case "behavior":
        return <ChatsSettingsView {...binding} />;
      case "privacy":
        return <PrivacySettingsView />;
      case "about":
        return <AboutSettingsView />;
      case "worktrees":
        return isController ? (
          <div className="mb-6">
            <WorktreeDefaultsSection {...binding} />
          </div>
        ) : null;
      case "shortcuts":
        return (
          <div className="space-y-6">
            <KeyboardShortcutsSettingsPanel />
            <KeybindingsFileSettingsSection resetEpoch={resetEpoch} />
          </div>
        );
      case "usage":
        return <UsageSettingsPanel overviewExtra={<UsageLimitSettingsSection {...binding} />} />;
      default:
        return null;
    }
  };

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogPopup className="h-[min(88vh,880px)] max-w-5xl overflow-hidden">
        <DialogHeader className="flex-row items-start justify-between gap-4 border-b border-[color:var(--color-border-light)] px-5 py-4 pe-12">
          <div className="min-w-0">
            <DialogTitle className="flex items-center gap-2">
              {t(activeSectionItem.label)}
              {activeSectionItem.badge ? (
                <Badge
                  variant="outline"
                  className="rounded-full px-2 font-normal tracking-normal text-muted-foreground"
                >
                  {t(activeSectionItem.badge)}
                </Badge>
              ) : null}
            </DialogTitle>
            <DialogDescription>{t(activeSectionItem.description)}</DialogDescription>
          </div>
          {activeSection === "shortcuts" ? (
            <KeyboardShortcutsResetButton />
          ) : isController ? (
            <Button
              size="xs"
              variant="outline"
              className="shrink-0"
              disabled={changedSettingLabels.length === 0}
              onClick={() => void restoreDefaults()}
            >
              <ResetIcon className="size-3.5" />
              {t("settings:advanced_restoreDefaults")}
            </Button>
          ) : null}
        </DialogHeader>
        <div className="flex min-h-0 flex-1">
          <nav
            aria-label={t("settings:settings_sections")}
            className="w-56 shrink-0 overflow-y-auto border-e border-[color:var(--color-border-light)]"
          >
            <SettingsSidebarNav
              activeSection={activeSection}
              accountsNeedingSignIn={accountSummary.needingSignIn}
              searchContext={{ accounts: accountSummary.searchAccounts }}
              onSelectSection={selectSection}
            />
          </nav>
          <div
            ref={contentScrollRef}
            className={cn(
              "min-w-0 flex-1 overflow-y-auto px-6 py-6",
              SETTINGS_PAGE_BACKGROUND_CLASS_NAME,
            )}
          >
            <SettingsComputerPicker section={activeSection} />
            {renderRouteOwnedPanel()}
            {/* Workflow owners stay mounted so drafts, request guards, and pending
                mutations retain dialog lifetime while inactive panels render no DOM. */}
            <div className="contents">
              <NotificationsSettingsPanel
                active={activeSection === "notifications"}
                settings={settings}
                defaults={defaults}
                updateSettings={updateSettings}
              />
              <AppSnapSettingsPanel
                active={activeSection === "appsnap"}
                settings={settings}
                defaults={defaults}
                updateSettings={updateSettings}
              />
              <ComputerSettingsPanel
                active={activeSection === "computer"}
                settings={settings}
                defaults={defaults}
                updateSettings={updateSettings}
              />
              <WorktreesSettingsPanel active={activeSection === "worktrees"} />
              <ArchivedSettingsPanel active={activeSection === "archived"} />
              <ModelsSettingsPanel
                active={activeSection === "models"}
                settings={settings}
                defaults={defaults}
                updateSettings={updateSettings}
                resetEpoch={resetEpoch}
              />
              <AccountsSettingsPanel
                active={activeSection === "accounts"}
                accountId={settingsAccountTarget}
                settings={settings}
                defaults={defaults}
                updateSettings={updateSettings}
                updateSettingsAndWait={updateSettingsAndWait}
                onOpenAccount={openAccount}
              />
              <ProvidersSettingsPanel
                active={activeSection === "providers"}
                providerTarget={settingsProviderTarget}
                settings={settings}
                defaults={defaults}
                updateSettings={updateSettings}
                updateSettingsAndWait={updateSettingsAndWait}
                resetEpoch={resetEpoch}
                onManageAccounts={manageAccounts}
              />
              <ExternalMcpSettingsPanel active={activeSection === "integrations"} />
              <AdvancedSettingsPanel
                active={activeSection === "advanced"}
                resetEpoch={resetEpoch}
              />
            </div>
          </div>
        </div>
      </DialogPopup>
    </Dialog>
  );
}
