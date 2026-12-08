// FILE: orchestration/Services/ProjectMemoryReactor.ts
// Purpose: Service contract for extracting automatic project memory after settled turns.
// Layer: Orchestration service

import { ServiceMap } from "effect";
import type { Effect, Scope } from "effect";

export interface ProjectMemoryReactorShape {
  /** Consume settled project turns until the surrounding scope closes. */
  readonly start: () => Effect.Effect<void, never, Scope.Scope>;
}

export class ProjectMemoryReactor extends ServiceMap.Service<
  ProjectMemoryReactor,
  ProjectMemoryReactorShape
>()("fhra/orchestration/Services/ProjectMemoryReactor") {}
