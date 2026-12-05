import { describe, expect, it } from "vitest";

import { projectInitials } from "./ProjectSidebarIcon";

describe("projectInitials", () => {
  it("uses the first letter of the first two words", () => {
    expect(projectInitials("landing-page")).toBe("LP");
    expect(projectInitials("alpha_platform")).toBe("AP");
    expect(projectInitials("beta service")).toBe("BS");
  });

  it("keeps one word to two letters rather than inventing a second word", () => {
    expect(projectInitials("fhra")).toBe("FH");
    expect(projectInitials("a")).toBe("A");
  });

  it("falls back to a placeholder for an empty label", () => {
    expect(projectInitials("   ")).toBe("?");
  });
});
