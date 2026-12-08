// FILE: LibrarySurface.tsx
// Purpose: The full-width chrome shared by the library routes (Notes, Whiteboards, App
//          Library, App Themes): route inset, top bar with the host picker, and content slot.
// Layer: Web route UI component
// Exports: LibrarySurface

import type { ReactNode } from "react";

import { RouteInsetSurface } from "./RouteInsetSurface";
import { RouteSurface, RouteSurfaceHeader } from "./RouteSurface";
import type { WorkspaceSurfacePath } from "./hosts/ComputerPicker";
import { WorkspaceSurfaceComputerPicker } from "./hosts/ComputerPicker";

export function LibrarySurface({
  path,
  children,
}: {
  path: WorkspaceSurfacePath;
  children: ReactNode;
}) {
  return (
    <RouteInsetSurface>
      <RouteSurface>
        <RouteSurfaceHeader>
          <WorkspaceSurfaceComputerPicker path={path} />
        </RouteSurfaceHeader>
        {children}
      </RouteSurface>
    </RouteInsetSurface>
  );
}
