import { Schema } from "effect";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import { removeLocalStorageItem, setLocalStorageItem } from "~/hooks/useLocalStorage";
import { useProfileIdentity } from "./useProfileIdentity";

function readIdentity() {
  const result: { current?: ReturnType<typeof useProfileIdentity> } = {};
  function Probe() {
    result.current = useProfileIdentity({ name: "Machine default", handle: "@local" });
    return null;
  }
  renderToStaticMarkup(<Probe />);
  return result.current!;
}

beforeEach(() => {
  for (const key of [
    "fhra:profile:name:v1",
    "fhra:profile:handle:v1",
    "fhra:profile:avatarImage:v1",
    "fhra:profile:avatarColor:v1",
  ])
    removeLocalStorageItem(key);
  setLocalStorageItem("fhra:profile:name:v1", "Local Name", Schema.String);
  setLocalStorageItem("fhra:profile:avatarImage:v1", "data:image/png;base64,local", Schema.String);
});

describe("profile identity source", () => {
  it("uses this device's stored name and avatar", () => {
    expect(readIdentity()).toMatchObject({
      name: "Local Name",
      avatarImage: "data:image/png;base64,local",
      canEdit: true,
      ssoImage: null,
      accountProfile: null,
    });
  });

  it("falls back to the machine defaults when nothing is stored", () => {
    removeLocalStorageItem("fhra:profile:name:v1");
    removeLocalStorageItem("fhra:profile:avatarImage:v1");
    expect(readIdentity()).toMatchObject({ name: "Machine default", avatarImage: null });
  });

  it("has no account avatar upload path", async () => {
    await expect(readIdentity().uploadAvatarPhoto()).rejects.toThrow("unavailable");
    await expect(readIdentity().removeUploadedAvatar()).rejects.toThrow("unavailable");
  });
});
