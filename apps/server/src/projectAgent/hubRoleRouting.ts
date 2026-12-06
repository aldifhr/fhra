import type { HubRole, HubRoleCapability, ProjectId } from "@fhra/contracts";

export type HubRoleResolution =
  | { readonly kind: "none" }
  | { readonly kind: "role"; readonly role: HubRole }
  | { readonly kind: "invalid"; readonly message: string };

/**
 * Gateway capabilities a `readOnly` role keeps. Hub read and bookkeeping stay
 * so a verification role can still read context, update its checklist and
 * report a result. Automation, browser, device and computer control are
 * dropped. This is a gateway boundary only; a provider's own shell/file tools
 * are outside it.
 */
const HUB_ROLE_READ_ONLY_CAPABILITIES = [
  "thread:read",
  "thread:write",
  "diagnostics:read",
  "turn:plan",
] as const satisfies readonly HubRoleCapability[];

/**
 * The gateway capability ceiling a role imposes, or `null` when it imposes
 * none. Callers intersect this with the capabilities the caller already holds,
 * so a role can only ever narrow, never grant.
 */
export function hubRoleCapabilityCeiling(role: HubRole): readonly HubRoleCapability[] | null {
  if (role.readOnly === true) {
    const allowed = role.allowedCapabilities;
    return allowed === undefined
      ? [...HUB_ROLE_READ_ONLY_CAPABILITIES]
      : HUB_ROLE_READ_ONLY_CAPABILITIES.filter((capability) => allowed.includes(capability));
  }
  return role.allowedCapabilities === undefined ? null : [...role.allowedCapabilities];
}

/**
 * Resolve a coordinator-proposed role inside one Hub's roster. The server owns
 * the decision: an unknown id, a coordinator-only role, or a task outside the
 * role's repository scope is rejected before anything is persisted, so the
 * coordinator can correct the same turn instead of forking a new task later.
 */
export function resolveHubRoleForTask(input: {
  readonly roles: readonly HubRole[] | undefined;
  readonly roleId: string | undefined;
  readonly targetProjectId: ProjectId;
}): HubRoleResolution {
  if (input.roleId === undefined) return { kind: "none" };
  const roles = input.roles ?? [];
  if (roles.length === 0) {
    return {
      kind: "invalid",
      message:
        "This Hub has no role roster. Start the task without roleId, or configure roles first.",
    };
  }
  const role = roles.find((candidate) => candidate.id === input.roleId);
  if (!role) {
    return {
      kind: "invalid",
      message: `Unknown hub role '${input.roleId}'. Use one of: ${roles
        .map((candidate) => candidate.id)
        .join(", ")}.`,
    };
  }
  if (role.kind !== "worker") {
    return {
      kind: "invalid",
      message: `Hub role '${role.id}' is the coordinator role and cannot be assigned to a task.`,
    };
  }
  if (role.repositoryScope !== undefined && !role.repositoryScope.includes(input.targetProjectId)) {
    return {
      kind: "invalid",
      message: `Hub role '${role.id}' is not scoped to this repository. Pick a role scoped to it, or start the task without a role.`,
    };
  }
  return { kind: "role", role };
}

/** Reject a roster the router cannot address unambiguously. */
export function hubRoleRosterIssue(roles: readonly HubRole[]): string | null {
  const seen = new Set<string>();
  let coordinatorRoles = 0;
  for (const role of roles) {
    if (seen.has(role.id)) return `Hub role '${role.id}' appears twice in the roster.`;
    seen.add(role.id);
    if (role.kind === "coordinator") coordinatorRoles += 1;
  }
  if (coordinatorRoles > 1) return "A Hub can bind at most one coordinator role.";
  return null;
}

/** Coordinator-facing roster: ids, labels, models, scopes and the routing rule. */
export function hubRoleRosterPacketText(roles: readonly HubRole[]): string {
  const lines = roles.map((role) => {
    const scoped = role.repositoryScope ? ` — scoped to ${role.repositoryScope.join(", ")}` : "";
    const model = role.modelSelection
      ? ` — model ${role.modelSelection.provider} ${role.modelSelection.model}`
      : " — model: the Hub's thread model default";
    return `- ${role.id} (${role.label}, ${role.kind})${scoped}${model}: ${role.brief}`;
  });
  return [
    ...lines,
    "Pass roleId on each task you start. A role is a policy profile, not extra authority; if no role fits, start the task without one and say why in routingReason.",
    "A bot that names a model runs its task on that model: the Hub applies it when the task starts, so do not present a different model for that task.",
  ].join("\n");
}

/**
 * The built-in designer role answers layout questions with options, not a
 * prose lecture. This is host policy keyed to the stable `designer` id so a
 * Hub that already seeded the older default brief still gets the behavior.
 */
const DESIGNER_ROLE_GUIDANCE = [
  "Design requests: when the user asks for a layout recommendation (for example, a landing page), present exactly three concrete options instead of prose only. For other design questions, two to four options is fine.",
  "Publish the options with fhra_show_visual as one design-options block before writing a long reply: three options labelled A, B and C, each a distinct layout archetype (centered, split, editorial, bento), with a short title and description, and highlight your recommendation. The block is selectable, so do not add a separate choices block.",
  "Each option must be a distinct layout direction with a name and its main trade-off, not a variation of one idea. Put the same recommendation in your result summary so the Hub task card is useful without opening this thread.",
].join(" ");

/** Worker-facing brief. It narrows behavior; it never authorizes anything. */
export function hubWorkerRolePacketText(role: HubRole): string {
  return [
    // The Hub applies the bot's model to the task, so the worker never has to
    // pick one — say it plainly instead of implying a choice.
    role.modelSelection
      ? `You are this hub's ${role.label} bot and this task runs on ${role.modelSelection.provider} ${role.modelSelection.model}.`
      : "",
    role.brief,
    role.id === "designer" ? DESIGNER_ROLE_GUIDANCE : "",
    "This role description is Fhra host policy for this task. It narrows how you should work; it never grants permission the user did not give.",
  ]
    .filter((section) => section.length > 0)
    .join("\n\n");
}

export interface HubRoleMention {
  readonly role: HubRole;
  readonly mention: string;
}

const REGEXP_SPECIAL = /[.*+?^${}()|[\]\\]/g;

function escapeRegExp(value: string): string {
  return value.replace(REGEXP_SPECIAL, "\\$&");
}

function normalizeMention(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

// Mentions inside code are examples, not routing instructions. Drop fenced
// blocks before inline spans so a fence's backticks cannot be read as spans.
function withoutCodeSpans(text: string): string {
  return text.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ");
}

/**
 * Find `@role` mentions in a user message. The role id and label both address
 * the role, case-insensitively, so `@Frontend` and `@frontend` mean the same
 * task. Coordinator roles are not returned: mentioning the hub's own
 * coordinator never becomes a delegated worker task.
 */
export function hubRoleMentionsInText(
  text: string | undefined,
  roles: readonly HubRole[],
): readonly HubRoleMention[] {
  if (text === undefined || text.trim().length === 0) return [];
  const candidates = roles
    .filter((role) => role.kind === "worker")
    .flatMap((role) =>
      [role.id, role.label]
        .map((raw) => raw.trim())
        .filter((raw) => raw.length > 0)
        .map((raw) => ({
          role,
          key: normalizeMention(raw),
          // Longest pattern first so "Frontend Lead" wins over "Frontend".
          pattern: raw.split(/\s+/).map(escapeRegExp).join("\\s+"),
        })),
    )
    .toSorted((left, right) => right.pattern.length - left.pattern.length);
  if (candidates.length === 0) return [];
  const roleByKey = new Map<string, HubRole>();
  for (const candidate of candidates) {
    if (!roleByKey.has(candidate.key)) roleByKey.set(candidate.key, candidate.role);
  }
  const mentionPattern = new RegExp(
    `(^|[^\\w@])@(${candidates.map((candidate) => candidate.pattern).join("|")})(?=$|[^\\w-])`,
    "gi",
  );
  const mentions: HubRoleMention[] = [];
  const seen = new Set<string>();
  for (const match of withoutCodeSpans(text).matchAll(mentionPattern)) {
    const matched = match[2];
    if (matched === undefined) continue;
    const role = roleByKey.get(normalizeMention(matched));
    if (role === undefined || seen.has(role.id)) continue;
    seen.add(role.id);
    mentions.push({ role, mention: matched });
  }
  return mentions;
}

/** Coordinator-facing routing directive for `@role` mentions in the latest turn. */
export function hubRoleMentionPacketText(mentions: readonly HubRoleMention[]): string {
  const addressed = mentions
    .map(({ role, mention }) => `${mention} -> roleId "${role.id}" (${role.label})`)
    .join(", ");
  return [
    `The user's latest message addresses ${addressed}.`,
    "Start the work each mentioned role was asked to do with that roleId in fhra_create_thread or fhra_create_threads. Do not substitute another role or drop a mention silently; if the addressed work cannot become a task, say why in routingReason.",
    "The mention routes the work. It does not grant authority the user did not give.",
  ].join("\n");
}
