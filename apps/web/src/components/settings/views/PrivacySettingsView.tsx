// FILE: PrivacySettingsView.tsx
// Purpose: Settings › Privacy: what Fhra may read on this computer (Safari sign-ins
//          for the in-app browser), where local conversations live, and Remote
//          diagnostics sharing.
// Layer: Settings view
// Exports: PrivacySettingsView

import { openSafariAccessSetup, useSafariAccessInfo } from "~/components/SafariAccessOnboarding";
import { DiagnosticsSettingsPanel } from "~/components/settings/DiagnosticsSettingsPanel";
import { SettingsRow, SettingsSection } from "~/components/settings/SettingsPanelPrimitives";
import { Button } from "~/components/ui/button";
import { useTranslation } from "~/i18n";
import { useSettingsDialogStore } from "~/settingsDialogStore";

function SafariAccessSection() {
  const { t } = useTranslation();
  const info = useSafariAccessInfo();
  // The bridge reports unsupported on web and on non-macOS desktops.
  if (info?.supported !== true) return null;
  const granted = info.fullDiskAccess === "granted";
  return (
    <SettingsSection title="settings:privacyBrowserAccessTitle">
      <SettingsRow
        id="setting-privacy-safari-access"
        title="settings:privacySafariAccessTitle"
        description="settings:privacySafariAccessDescription"
        status={t(
          granted
            ? "settings:privacySafariAccessGranted"
            : "settings:privacySafariAccessNotGranted",
        )}
        control={
          <Button size="sm" variant="outline" onClick={openSafariAccessSetup}>
            {t(
              granted ? "settings:privacySafariAccessReview" : "settings:privacySafariAccessSetUp",
            )}
          </Button>
        }
      />
    </SettingsSection>
  );
}

function LocalDataSection() {
  const { t } = useTranslation();
  return (
    <SettingsSection title="settings:privacyLocalDataTitle">
      <SettingsRow
        id="setting-privacy-local-data"
        title="settings:privacyLocalDataRowTitle"
        description="settings:privacyLocalDataRowDescription"
        control={
          <Button
            size="sm"
            variant="outline"
            onClick={() => useSettingsDialogStore.getState().setSection("archived")}
          >
            {t("settings:privacyManageArchive")}
          </Button>
        }
      />
    </SettingsSection>
  );
}

export function PrivacySettingsView() {
  return (
    <div className="space-y-6">
      <SafariAccessSection />
      <LocalDataSection />
      <DiagnosticsSettingsPanel />
    </div>
  );
}
