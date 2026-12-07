import { readExecutionContext } from "./executionContext";

/** Local-only builds have one controller identity, so query keys need no account scope. */
export function controlAccountScope(): string {
  return "local";
}

export function windowQueryNamespace(key: readonly unknown[]): readonly unknown[] {
  const context = readExecutionContext();
  if (key[0] === "account" || key[0] === "remoteHosts") {
    return ["control", context?.controller.environmentId ?? "legacy", ...key];
  }
  const remote = context?.remote;
  return [
    "execution",
    remote ? [remote.accountAuthority, remote.userId, remote.organizationId] : "local",
    context?.execution.environmentId ?? "legacy",
    ...key,
  ];
}
