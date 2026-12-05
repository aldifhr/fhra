// FILE: desktop-artifact-identity.ts
// Purpose: Keeps packaged metadata, native identity and artifact names aligned.
import { fhraDesktopIdentity, type FhraPackagedDesktopFlavor } from "@fhra/shared/desktopIdentity";

export function createDesktopArtifactIdentity(input: {
  readonly platform: "mac" | "linux" | "win";
  readonly flavor: FhraPackagedDesktopFlavor;
}) {
  // Stable's NSIS GUID deliberately survives public bundle ID changes. An
  // experimental installer must not register itself as that same product;
  // Beta and Remote have their own installer GUIDs.
  if (input.platform === "win" && !["production", "beta", "remote"].includes(input.flavor)) {
    throw new Error("Isolated desktop flavors are currently supported on macOS and Linux only.");
  }
  const identity = fhraDesktopIdentity(input.flavor);
  const suffix = input.flavor === "production" ? "" : `-${input.flavor}`;
  return {
    identity,
    packageMetadata: {
      name: `fhra-desktop${suffix}`,
      productName: identity.displayName,
      fhraDesktopFlavor: input.flavor,
      // Electron takes the Wayland app_id and X11 WM_CLASS from desktopName. Pin it to the
      // Linux executable/desktop-entry/StartupWMClass name instead of the slug Electron
      // derives from productName, so GNOME can match the window to this flavor's entry.
      ...(input.platform === "linux"
        ? { desktopName: `${identity.userDataDirectoryName}.desktop` }
        : {}),
    },
    buildConfig: {
      appId: identity.bundleId,
      productName: identity.displayName,
      artifactName: `${identity.displayName.replaceAll(" ", "-")}-\${version}-\${arch}.\${ext}`,
      ...(input.flavor !== "production"
        ? { protocols: [{ name: identity.displayName, schemes: [identity.scheme] }] }
        : {}),
    },
    releaseDirectoryName: `release${suffix}`,
  };
}
