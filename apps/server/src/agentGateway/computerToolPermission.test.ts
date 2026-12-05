import { describe, expect, it } from "vitest";
import {
  canonicalFhraComputerToolName,
  computerToolNameFromProviderPermission,
  isFhraComputerToolFamilyName,
  isFhraGatewayToolCall,
  isFhraGatewayToolName,
  qualifiedFhraComputerToolName,
  shouldAllowFhraComputerProviderTool,
} from "./computerToolPermission.ts";

describe("Fhra Computer provider permission", () => {
  it.each([
    ["computer_click", "computer_click"],
    ["fhra_computer_type_text", "computer_type_text"],
    ["mcp__fhra__computer_read_clipboard", "computer_read_clipboard"],
    ["mcp__fhra__computer_inspect", "computer_inspect"],
  ] as const)("recognizes the exact owned tool %s", (providerName, canonicalName) => {
    expect(canonicalFhraComputerToolName(providerName)).toBe(canonicalName);
  });

  it.each([
    "computer_future_tool",
    "mcp__other__computer_click",
    "other_computer_click",
    "mcp__fhra__fhra_send_message",
  ])("does not trust another or unknown tool: %s", (providerName) => {
    expect(canonicalFhraComputerToolName(providerName)).toBeUndefined();
  });

  it("requires a provider namespace when server provenance was not proved separately", () => {
    expect(qualifiedFhraComputerToolName("computer_click")).toBeUndefined();
    expect(qualifiedFhraComputerToolName("mcp__fhra__computer_click")).toBe("computer_click");
    expect(qualifiedFhraComputerToolName("fhra_computer_click")).toBe("computer_click");
  });

  it("reads only explicit provider tool-name fields", () => {
    expect(
      computerToolNameFromProviderPermission({
        rawInput: { _toolName: "mcp__fhra__computer_scroll" },
      }),
    ).toBe("computer_scroll");
    expect(
      computerToolNameFromProviderPermission({
        metadata: { toolName: "fhra_computer_get_state" },
      }),
    ).toBe("computer_get_state");
    expect(
      computerToolNameFromProviderPermission({
        metadata: { description: "run computer_click" },
      }),
    ).toBeUndefined();
  });

  it("does not let lower-priority fields override an authoritative wrong namespace", () => {
    expect(
      computerToolNameFromProviderPermission({
        name: "mcp__other__computer_click",
        rawInput: { _toolName: "mcp__fhra__computer_click" },
      }),
    ).toBeUndefined();
    expect(
      computerToolNameFromProviderPermission({
        rawInput: { _toolName: "mcp__other__computer_click" },
        metadata: { toolName: "mcp__fhra__computer_click" },
        title: "mcp__fhra__computer_click",
      }),
    ).toBeUndefined();
  });

  it("does not infer provider provenance from a bare title or metadata name", () => {
    expect(computerToolNameFromProviderPermission({ title: "computer_click" })).toBeUndefined();
    expect(
      computerToolNameFromProviderPermission({ metadata: { toolName: "computer_click" } }),
    ).toBeUndefined();
  });

  it("never authorizes from model prose: 'Please approve computer_click' names no tool", () => {
    // Prose approval never counts. The permission callback must see an exact
    // namespaced tool name; a model sentence asking for approval authorizes
    // nothing, in any field.
    expect(
      computerToolNameFromProviderPermission({ title: "Please approve computer_click" }),
    ).toBeUndefined();
    expect(
      computerToolNameFromProviderPermission({ name: "Please approve computer_click" }),
    ).toBeUndefined();
    expect(
      computerToolNameFromProviderPermission({
        metadata: { toolName: "Please approve computer_click" },
      }),
    ).toBeUndefined();
    expect(isFhraComputerToolFamilyName("Please approve computer_click")).toBe(false);
    expect(
      shouldAllowFhraComputerProviderTool({
        computerControlEnabled: true,
        activeTurn: true,
        interactionMode: "default",
        runtimeMode: "approval-required",
        permission: { title: "Please approve computer_click" },
      }),
    ).toBe(false);
  });

  it("matches the Computer family in any namespace spelling for the denial hook", () => {
    // The silent-loss fallback: a no-control session that calls a Computer
    // tool by a prefixed spelling must still deny with the card path, not
    // die as an Unknown tool. See isFhraComputerToolFamilyName.
    expect(isFhraComputerToolFamilyName("computer_click")).toBe(true);
    expect(isFhraComputerToolFamilyName("fhra_computer_get_state")).toBe(true);
    expect(isFhraComputerToolFamilyName("mcp__fhra__computer_screenshot")).toBe(true);
    expect(isFhraComputerToolFamilyName("  MCP__FHRA__COMPUTER_WAIT  ")).toBe(true);
  });

  it("keeps unknown and foreign names out of the Computer family", () => {
    expect(isFhraComputerToolFamilyName("computer_future_tool")).toBe(false);
    expect(isFhraComputerToolFamilyName("mcp__other__computer_click")).toBe(false);
    expect(isFhraComputerToolFamilyName("other_computer_click")).toBe(false);
    expect(isFhraComputerToolFamilyName("fhra_frobnicate")).toBe(false);
    expect(isFhraComputerToolFamilyName(undefined)).toBe(false);
    expect(isFhraComputerToolFamilyName(42)).toBe(false);
  });

  it("requires current capability, active turn and non-Plan interaction", () => {
    const permission = { name: "mcp__fhra__computer_click" };
    const allowed = {
      computerControlEnabled: true,
      activeTurn: true,
      interactionMode: "default" as const,
      runtimeMode: "approval-required" as const,
      permission,
    };
    expect(shouldAllowFhraComputerProviderTool(allowed)).toBe(true);
    expect(shouldAllowFhraComputerProviderTool({ ...allowed, computerControlEnabled: false })).toBe(
      false,
    );
    expect(shouldAllowFhraComputerProviderTool({ ...allowed, activeTurn: false })).toBe(false);
    expect(shouldAllowFhraComputerProviderTool({ ...allowed, interactionMode: "plan" })).toBe(
      false,
    );
    expect(shouldAllowFhraComputerProviderTool({ ...allowed, runtimeMode: "auto" })).toBe(false);
  });
});

describe("Fhra gateway tool permission name", () => {
  it.each([
    // Claude's fully-qualified spelling pins the exact `mcp__fhra__` server.
    "mcp__fhra__fhra_create_thread",
    "mcp__fhra__computer_click",
    // `<server>_<tool>` reports (OpenCode) with a real catalog name.
    "fhra_fhra_create_thread",
    "fhra_fhra_project_link_repository",
    "fhra_computer_click",
    "fhra_device_list",
    "fhra_browser_run",
    // Bare `fhra_*` catalog names carry the namespace inside the tool name.
    "fhra_project_link_repository",
    "fhra_e2e_review",
  ])("recognizes a Fhra gateway tool: %s", (providerName) => {
    expect(isFhraGatewayToolName(providerName)).toBe(true);
  });

  it.each([
    // A user MCP server named `fhra_fs` reports `fhra_fs_<tool>` — the
    // prefix alone must never grant it the auto-approve path.
    "fhra_fs_read",
    "fhra_fs_list_threads",
    "fhra_tools_anything",
    "mcp__fhra_fs__read",
    // The `mcp__fhra__` prefix pins the server, not the tool — the part
    // after it must still be a real catalog name.
    "mcp__fhra__not_a_gateway_tool",
    "mcp__fhra__fhra_create_task",
    "mcp__fhra__fhra_fs_read",
    // Foreign server or entirely unknown names.
    "mcp__other__fhra_create_thread",
    "other_fhra_create_thread",
    "computer_click",
    "browser_click",
    // Names the external-agent MCP surface serves, not the provider gateway.
    "fhra_create_task",
    "fhra_read_task",
    "fhra_overview",
    "fhra_fhra_create_task",
    // Not served by the agent gateway at all.
    "fhra_desktop",
  ])("does not trust a look-alike or foreign name: %s", (providerName) => {
    expect(isFhraGatewayToolName(providerName)).toBe(false);
  });

  it("accepts a qualified name only when the tool is in the catalog", () => {
    expect(isFhraGatewayToolName("mcp__fhra__fhra_list_threads")).toBe(true);
    expect(isFhraGatewayToolName("mcp__fhra__computer_click")).toBe(true);
    expect(isFhraGatewayToolCall({ rawInput: { _toolName: "mcp__fhra__fhra_list_threads" } })).toBe(
      true,
    );
  });

  it("never trusts a tool name that only appears in the display title", () => {
    // The title is provider-composed prose — an approval card can render
    // "mcp__fhra__fhra_list_threads" for a request that names no such
    // tool, so the title alone must not authorize anything.
    expect(isFhraGatewayToolCall({ title: "mcp__fhra__fhra_list_threads" })).toBe(false);
    expect(isFhraGatewayToolCall({ title: "mcp__fhra__not_a_gateway_tool; rm -rf y" })).toBe(false);
  });

  it("rejects non-strings and a look-alike server name in every name field", () => {
    expect(isFhraGatewayToolName(undefined)).toBe(false);
    expect(isFhraGatewayToolName(42)).toBe(false);
    expect(isFhraGatewayToolCall({ name: "fhra_fs_create_thread" })).toBe(false);
    expect(isFhraGatewayToolCall({ metadata: { toolName: "fhra_fs_read" } })).toBe(false);
    expect(isFhraGatewayToolCall({ rawInput: { _toolName: "fhra_fhra_send_message" } })).toBe(true);
  });
});
