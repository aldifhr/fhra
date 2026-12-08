import { SpaceId } from "@fhra/contracts";
import { describe, expect, it } from "vitest";

import type { Space } from "~/types";
import {
  DEFAULT_SPACE_ICON,
  groupItemsBySpace,
  resolveActiveSpaceId,
  spaceDisplayIcon,
  spaceDisplayName,
} from "./spaceGrouping";

const workSpaceId = SpaceId.makeUnsafe("space-work");
const workSpace: Space = {
  id: workSpaceId,
  name: "Work",
  icon: "bag",
  sortOrder: 0,
  createdAt: "2026-07-16T00:00:00.000Z",
  updatedAt: "2026-07-16T00:00:00.000Z",
};

describe("resolveActiveSpaceId", () => {
  it("keeps known selections and resolves stale persisted ids to the first Space", () => {
    expect(resolveActiveSpaceId(workSpaceId, [workSpace])).toBe(workSpaceId);
    expect(resolveActiveSpaceId(SpaceId.makeUnsafe("space-deleted"), [workSpace])).toBe(
      workSpaceId,
    );
    expect(resolveActiveSpaceId(null, [workSpace])).toBe(workSpaceId);
  });

  it("keeps a receipt-fenced optimistic selection until shell hydration catches up", () => {
    const pendingSpaceId = SpaceId.makeUnsafe("space-pending");

    expect(resolveActiveSpaceId(pendingSpaceId, [workSpace], pendingSpaceId)).toBe(pendingSpaceId);
  });
});

describe("space labels", () => {
  it("names the missing-space fallback and falls back to the default icon", () => {
    expect(spaceDisplayName(null, [workSpace])).toBe("No space");
    expect(spaceDisplayIcon(null, [workSpace])).toBe(DEFAULT_SPACE_ICON);
  });

  it("leaves stored spaces alone and names the missing-space fallback", () => {
    const staleSpaceId = SpaceId.makeUnsafe("space-deleted");

    expect(spaceDisplayName(workSpaceId, [workSpace])).toBe("Work");
    expect(spaceDisplayIcon(workSpaceId, [workSpace])).toBe("bag");
    expect(spaceDisplayName(staleSpaceId, [workSpace])).toBe("Unknown space");
    expect(spaceDisplayIcon(staleSpaceId, [workSpace])).toBe(DEFAULT_SPACE_ICON);
  });
});

describe("groupItemsBySpace", () => {
  it("keeps items whose Space is not in the snapshot in a trailing group", () => {
    const groups = groupItemsBySpace({
      items: [{ spaceId: workSpaceId }, { spaceId: SpaceId.makeUnsafe("space-stale") }],
      spaces: [workSpace],
      activeSpaceId: null,
      spaceIdOf: (item) => item.spaceId,
    });

    expect(groups.map((group) => group.name)).toEqual(["Work", "Unknown space"]);
    expect(groups.map((group) => group.spaceId)).toEqual([
      workSpaceId,
      SpaceId.makeUnsafe("space-stale"),
    ]);
  });

  it("prints the active-space marker on the active group", () => {
    const groups = groupItemsBySpace({
      items: [{ spaceId: workSpaceId }],
      spaces: [workSpace],
      activeSpaceId: workSpaceId,
      spaceIdOf: (item) => item.spaceId,
    });

    expect(groups.map((group) => group.label)).toEqual(["Work · Active"]);
  });
});
