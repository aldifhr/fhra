import { Schema } from "effect";

import { ProjectId, TrimmedNonEmptyString } from "./baseSchemas";

export const HUB_ROLE_ID_MAX_LENGTH = 32;
export const HUB_ROLE_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/;
export const HUB_ROLES_MAX = 8;
export const HUB_ROLE_LABEL_MAX_LENGTH = 40;
export const HUB_ROLE_BRIEF_MAX_LENGTH = 2_000;

/**
 * Stable id of one role in a Hub's roster. The coordinator proposes it with a
 * task; the Hub normalizes and freezes it with the task decision.
 */
export const HubRoleId = TrimmedNonEmptyString.check(
  Schema.isMaxLength(HUB_ROLE_ID_MAX_LENGTH),
  Schema.isPattern(HUB_ROLE_ID_PATTERN),
);
export type HubRoleId = typeof HubRoleId.Type;

export const HubRoleLabel = TrimmedNonEmptyString.check(
  Schema.isMaxLength(HUB_ROLE_LABEL_MAX_LENGTH),
);
export type HubRoleLabel = typeof HubRoleLabel.Type;

/**
 * A role is a named policy profile for one Hub. `coordinator` binds to the
 * Hub's coordinator thread; `worker` roles are assigned to delegated tasks.
 * The brief is context injected into the role's turns, never authorization.
 */
export const HubRoleKind = Schema.Literals(["coordinator", "worker"]);
export type HubRoleKind = typeof HubRoleKind.Type;

/**
 * Gateway capability names a role may restrict. Mirrors the server's
 * `AgentGatewayCapability` union so this contract carries no server import.
 */
export const HubRoleCapability = Schema.Literals([
  "thread:read",
  "thread:write",
  "automation:write",
  "diagnostics:read",
  "browser:control",
  "device:control",
  "computer:control",
  "turn:plan",
]);
export type HubRoleCapability = typeof HubRoleCapability.Type;

export const HubRole = Schema.Struct({
  id: HubRoleId,
  label: HubRoleLabel,
  kind: HubRoleKind,
  brief: Schema.String.check(Schema.isMaxLength(HUB_ROLE_BRIEF_MAX_LENGTH)),
  /**
   * Convenience ceiling: keep hub read/bookkeeping tools, drop automation,
   * browser, device and computer control. Gateway-only; a provider's native
   * shell/file tools are outside this boundary.
   */
  readOnly: Schema.optional(Schema.Boolean),
  /**
   * Hard ceiling for this role's gateway capabilities. It can only remove
   * capabilities the caller already holds, never add one.
   */
  allowedCapabilities: Schema.optional(
    Schema.Array(HubRoleCapability).check(Schema.isMaxLength(8)),
  ),
  /** When set, a task using this role must target one of these projects. */
  repositoryScope: Schema.optional(Schema.Array(ProjectId).check(Schema.isMaxLength(64))),
});
export type HubRole = typeof HubRole.Type;

export const HubRoleRoster = Schema.Array(HubRole).check(Schema.isMaxLength(HUB_ROLES_MAX));
export type HubRoleRoster = typeof HubRoleRoster.Type;

/**
 * Built-in roster a Hub can opt into. Seeding copies these values into the
 * Hub's own config; later edits never reseed automatically.
 */
export const DEFAULT_HUB_ROLES: readonly HubRole[] = [
  {
    id: "cto",
    label: "CTO",
    kind: "coordinator",
    brief:
      "Owns the plan and routes work. Never writes application code; delegates implementation and verification to worker roles.",
  },
  {
    id: "frontend",
    label: "Frontend",
    kind: "worker",
    brief:
      "Owns UI, client state and component tests. Keep changes inside the linked web app and follow existing design-system components.",
  },
  {
    id: "backend",
    label: "Backend",
    kind: "worker",
    brief:
      "Owns server behavior, contracts and persistence. Keep changes additive and replay-safe, and cover them with focused tests.",
  },
  {
    id: "designer",
    label: "Designer",
    kind: "worker",
    brief:
      "Owns visual and UX artifacts. For a layout request, present exactly three concrete layout options (distinct directions, not variations of one) with fhra_show_visual as one design-options block labelled A, B and C, highlight the recommendation, and do not mutate unrelated application code.",
  },
  {
    id: "qa",
    label: "QA",
    kind: "worker",
    brief:
      "Verifies behavior against the task's acceptance criteria. Reproduce issues and report evidence and progress; do not modify application code.",
    readOnly: true,
  },
];
