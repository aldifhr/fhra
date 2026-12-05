// FILE: HubRolesEditor.tsx
// Purpose: Edit the fixed roles a Hub coordinator may route work to.
// Layer: Group settings UI
// Exports: HubRolesEditor

import {
  DEFAULT_HUB_ROLES,
  HUB_ROLE_BRIEF_MAX_LENGTH,
  HUB_ROLE_ID_MAX_LENGTH,
  HUB_ROLE_LABEL_MAX_LENGTH,
  HUB_ROLES_MAX,
  type HubRole,
} from "@fhra/contracts";

import {
  SettingsCard,
  SettingsEmptyState,
  SettingsSectionShell,
} from "~/components/settings/SettingsPanelPrimitives";
import { SettingsSelectControl } from "~/components/settings/SettingControls";
import { Button } from "~/components/ui/button";
import { dialogFieldLabelClassName } from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { SelectItem } from "~/components/ui/select";
import { Switch } from "~/components/ui/switch";
import { PlusIcon, XIcon } from "~/lib/icons";
import { useTranslation } from "~/i18n";

import { CharacterCountTextarea } from "./CharacterCountTextarea";

export function HubRolesEditor(props: {
  readonly roles: readonly HubRole[];
  readonly onChange: (roles: readonly HubRole[]) => void;
}) {
  const { t } = useTranslation();
  const { roles, onChange } = props;

  const addRole = () => {
    if (roles.length >= HUB_ROLES_MAX) return;
    let number = roles.length + 1;
    const usedIds = new Set(roles.map((role) => role.id));
    while (usedIds.has(`role-${number}`)) number += 1;
    onChange([
      ...roles,
      { id: `role-${number}`, label: `Role ${number}`, kind: "worker", brief: "" },
    ]);
  };

  const replaceRole = (index: number, next: HubRole | null) => {
    onChange(
      next === null
        ? roles.filter((_, roleIndex) => roleIndex !== index)
        : roles.map((role, roleIndex) => (roleIndex === index ? next : role)),
    );
  };

  const updateRole = (index: number, patch: Partial<HubRole>) => {
    const current = roles[index];
    if (current === undefined) return;
    const next = [...roles];
    next[index] = { ...current, ...patch };
    onChange(next);
  };

  return (
    <SettingsSectionShell
      title="workspace:hubRoles"
      action={
        <div className="flex items-center gap-2">
          {roles.length === 0 ? (
            <Button size="xs" variant="outline" onClick={() => onChange([...DEFAULT_HUB_ROLES])}>
              {t("workspace:useDefaultRoles")}
            </Button>
          ) : null}
          <Button
            size="xs"
            variant="outline"
            disabled={roles.length >= HUB_ROLES_MAX}
            onClick={addRole}
          >
            <PlusIcon className="size-3.5" />
            {t("workspace:addRole")}
          </Button>
        </div>
      }
    >
      <p className="mb-3 px-1 text-ui-sm text-muted-foreground">
        {t("workspace:hubRolesDescription")}
      </p>
      {roles.length === 0 ? (
        <SettingsEmptyState layout="status">{t("workspace:noHubRoles")}</SettingsEmptyState>
      ) : (
        <SettingsCard>
          {roles.map((role, index) => {
            const idBase = `hub-role-${index}`;
            const roleName = role.label.trim() || role.id || `#${index + 1}`;
            // Rows are append/remove only and every field is controlled, so the
            // index is the stable identity while the editable role id changes.
            return (
              // oxlint-disable-next-line react/no-array-index-key
              <div key={index} className="space-y-3 px-4 py-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <label className={dialogFieldLabelClassName} htmlFor={`${idBase}-label`}>
                      {t("workspace:hubRoleLabel")}
                    </label>
                    <Input
                      id={`${idBase}-label`}
                      value={role.label}
                      maxLength={HUB_ROLE_LABEL_MAX_LENGTH}
                      placeholder={t("workspace:hubRoleLabelPlaceholder")}
                      onChange={(event) => updateRole(index, { label: event.target.value })}
                    />
                  </div>
                  <div className="w-40 space-y-1.5">
                    <span className={dialogFieldLabelClassName}>{t("workspace:hubRoleKind")}</span>
                    <SettingsSelectControl
                      value={role.kind}
                      ariaLabel={t("workspace:hubRoleKindFor", { value0: roleName })}
                      valueContent={
                        role.kind === "coordinator"
                          ? t("workspace:hubRoleKind_coordinator")
                          : t("workspace:hubRoleKind_worker")
                      }
                      onValueChange={(value) =>
                        updateRole(index, { kind: value as HubRole["kind"] })
                      }
                    >
                      <SelectItem value="worker">{t("workspace:hubRoleKind_worker")}</SelectItem>
                      <SelectItem value="coordinator">
                        {t("workspace:hubRoleKind_coordinator")}
                      </SelectItem>
                    </SettingsSelectControl>
                  </div>
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    className="mt-6"
                    aria-label={t("workspace:removeHubRole", { value0: roleName })}
                    onClick={() => replaceRole(index, null)}
                  >
                    <XIcon className="size-3.5" />
                  </Button>
                </div>
                <div className="flex items-start gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <label className={dialogFieldLabelClassName} htmlFor={`${idBase}-id`}>
                      {t("workspace:hubRoleId")}
                    </label>
                    <Input
                      id={`${idBase}-id`}
                      value={role.id}
                      maxLength={HUB_ROLE_ID_MAX_LENGTH}
                      spellCheck={false}
                      className="font-mono"
                      onChange={(event) => updateRole(index, { id: event.target.value })}
                    />
                    <p className="text-ui-xs text-muted-foreground">
                      {t("workspace:hubRoleIdHelp")}
                    </p>
                  </div>
                  <label className="flex items-center gap-2 pt-6 text-ui-sm text-foreground">
                    <Switch
                      checked={role.readOnly === true}
                      aria-label={t("workspace:hubRoleReadOnlyFor", { value0: roleName })}
                      onCheckedChange={(checked) =>
                        updateRole(index, { readOnly: checked === true })
                      }
                    />
                    {t("workspace:hubRoleReadOnly")}
                  </label>
                </div>
                <div className="space-y-1.5">
                  <span className={dialogFieldLabelClassName}>{t("workspace:hubRoleBrief")}</span>
                  <CharacterCountTextarea
                    value={role.brief}
                    maxChars={HUB_ROLE_BRIEF_MAX_LENGTH}
                    helper={t("workspace:hubRoleBriefHelp")}
                    placeholder={t("workspace:hubRoleBriefPlaceholder")}
                    aria-label={t("workspace:hubRoleBriefFor", { value0: roleName })}
                    onChange={(event) => updateRole(index, { brief: event.target.value })}
                  />
                </div>
              </div>
            );
          })}
        </SettingsCard>
      )}
    </SettingsSectionShell>
  );
}
