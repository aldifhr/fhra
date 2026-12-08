# Fhra / FhraQA operating mode

Status: **design spec, not implemented**.
Assumptions (correct these in one line if wrong):

- **ADE** = Agentic Development Environment.
- **Fhra** = the general ADE; **FhraQA** = the same environment constrained to verification work.
- "Switch mode" means one switch inside one app, not a second installed app.
- QA may read code, run tests, and write reports/evidence; it must not edit application source
  or widen its own permissions.

## 1. Summary

Add a server-owned, workspace-wide `operatingMode` with two values, `fhra` (default) and
`fhra-qa`. The mode is a **policy preset plus a permission ceiling**:
new work inherits QA defaults, existing work is untouched, and the server rejects attempts to
widen a QA-mode thread. The UI shows the active mode and exposes the switch in Settings.

This is deliberately not a new desktop flavor. A flavor (`beta`, `cua`, `remote`, …) owns a
separate bundle id, URL scheme, update channel and data home. Use a `qa` flavor only if QA must
not see dev projects or threads at all. That isolation cannot be achieved by a setting.

| Option                     | Identity                      | Data     | Cost    | Fits "switch mode" |
| -------------------------- | ----------------------------- | -------- | ------- | ------------------ |
| Operating mode (this spec) | one app, label changes        | shared   | low     | yes                |
| Desktop flavor `qa`        | separate app/scheme/home      | isolated | high    | no                 |
| Both                       | separate app plus policy gate | isolated | highest | partly             |

## 2. Current model (verified)

| Piece              | Location                                                         | Fact                                                                                                                      |
| ------------------ | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Server settings    | `packages/contracts/src/settings.ts`                             | `ServerSettings` + `ServerSettingsPatch`; decoding defaults make new fields additive                                      |
| Settings transport | `apps/web/src/appSettings.ts`                                    | `AppSettingsSchema`, `serverSettingsToAppSettings`, `appSettingsPatchToServerSettingsPatch`, first-run migration key list |
| Persistence        | `apps/server/src/serverSettings.ts`                              | atomic JSON file; no SQL migration for a new settings field                                                               |
| Settings UI        | `apps/web/src/components/settings/views/GeneralSettingsView.tsx` | `SettingsSection` / `SettingsRow` / `SettingsSelectControl`                                                               |
| Branding           | `apps/web/index.html`, `apps/web/src/components/Sidebar.tsx`     | page title `Fhra`; existing beta pill uses `text-ui-xs`                                                                   |
| Runtime mode       | `packages/contracts/src/orchestration.ts`                        | `approval-required` / `full-access`; creation ceiling in `apps/server/src/agentGateway/creationCoordinator.ts`            |
| QA role            | `docs/specs/2026-12-05-role-based-hub-orchestrator.md`           | defines `qa` with `readOnly`; backend-only, not implemented                                                               |

Name collision: `workspaceMode` already means the Workspace rail section
(`apps/web/src/railShellStore.ts`) and `defaultThreadEnvMode` means local/worktree.
The new setting must be called **`operatingMode`**.

## 3. Contract

```ts
// packages/contracts/src/settings.ts
export const AppOperatingMode = Schema.Literals(["fhra", "fhra-qa"]);
export type AppOperatingMode = typeof AppOperatingMode.Type;
export const DEFAULT_APP_OPERATING_MODE: AppOperatingMode = "fhra";

// ServerSettings
operatingMode: AppOperatingMode.pipe(
  Schema.withDecodingDefault(() => DEFAULT_APP_OPERATING_MODE),
),

// ServerSettingsPatch
operatingMode: Schema.optionalKey(AppOperatingMode),
```

Decode-additive: existing settings files decode with `fhra`. No migration version bump.
`ServerSettingsView = ServerSettings`, so the field is readable by every client and follows
settings-change streams.

## 4. Web plumbing

- `AppSettingsSchema`: `operatingMode`, default `fhra`.
- `serverSettingsToAppSettings`: `operatingMode: settings.operatingMode`.
- `appSettingsPatchToServerSettingsPatch`: validate against both literals before forwarding.
- `buildInitialServerSettingsMigrationPatch` key list: add `operatingMode` so a stale local
  value cannot override the server default.

## 5. UI (authorized by the original request)

1. Settings › General: a `SettingsRow` "Operating mode" with `SettingsSelectControl`
   (`Fhra` / `FhraQA`), using the existing reset button pattern. Copy goes in
   `packages/shared/src/locales/en/settings.json`.
2. Sidebar: replace/augment the beta pill with a `FhraQA` pill when `operatingMode === "fhra-qa"`.
   Reuse the pill markup and `text-ui-xs`; do not add fixed font sizes.
3. `apps/web/index.html`: set `<title>FhraQA</title>` when the mode is QA (desktop clients do
   not need the packaged identity to change).
4. No other navigation, layout or composer changes.

## 6. Server behavior

### Phase 1 — preset

- `operatingMode` is stored and broadcast like other server settings.
- New threads in `fhra-qa` default to `approval-required` unless the caller selects explicitly;
  the creator still cannot exceed its own runtime mode.
- Existing threads keep their frozen `runtimeMode`; switching mode never rewrites them.

### Phase 2 — ceiling

- While in `fhra-qa`, reject `synara_create_threads` / `synara_create_thread` requests with
  `runtimeMode: "full-access"` at `creationCoordinator.ts`, before any thread is created.
- Reject a role whose `runtimeMode` or capabilities widen the QA baseline; intersect with the
  role ceilings from the role-based orchestrator spec.
- Block file-mutation gateway capabilities (`thread:write` and equivalents) for QA-mode threads;
  keep `thread:read`, test execution and browser tools.
- Document the limit: a shell command can still write files. Provider approval is the backstop;
  no claim of a filesystem sandbox.

### Phase 3 — playbook (only after the role spec lands)

Seed the hub roster with the `qa` role in QA mode and inject a short QA brief into the context
packet with `provenance: host-policy`. Do not invent a generic system-prompt hook for ordinary
threads; no such injection point exists today.

## 7. Data and replay

- Settings file change is additive; old files decode as `fhra`.
- Mode changes are server-owned and revisioned like other settings updates.
- A role/thread created before a switch keeps its mode and permissions. Retrying a frozen task
  with a widened mode is a plan conflict (`invalid`), not a silent rewrite.
- No cross-app reads; this mode never reads `~/.fhra-qa` or any flavor's home.

## 8. Tests

- Contracts: old settings JSON decodes to `fhra`; unknown mode rejected; patch accepts both values.
- `appSettings.test.ts`: round-trip both directions, migration key included.
- Web: Settings row updates and resets; pill renders only in QA mode; no fixed-size font tokens.
- Server: QA mode rejects `full-access` creation before persistence; existing thread untouched.
- Run `bun run fmt:check`, `bun run lint`, `bun run typecheck`, and the affected Vitest suites.

## 9. Open decisions

- Is a separate `qa` desktop flavor required for data isolation?
- Is source read-only absolute, or may QA edit test files?
- Is the switch global per server, per project, or per thread/hub? This spec assumes global.
- Does FhraQA need its own provider/model defaults, or only its permission ceiling?
