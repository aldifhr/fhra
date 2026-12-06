/**
 * CustomEndpointAdapter - Fhra's own runtime for a Settings → Providers →
 * Custom providers endpoint.
 *
 * Unlike every CLI/ACP runtime, no child process backs an endpoint session:
 * Fhra owns the turn loop, so the adapter keeps the transcript and streams the
 * endpoint's answer into the canonical runtime events itself.
 *
 * @module CustomEndpointAdapter
 */
import { ServiceMap } from "effect";

import type { ProviderAdapterError } from "../Errors.ts";
import type { ProviderAdapterShape } from "./ProviderAdapter.ts";

export interface CustomEndpointAdapterShape extends ProviderAdapterShape<ProviderAdapterError> {
  readonly provider: "customEndpoint";
}

export class CustomEndpointAdapter extends ServiceMap.Service<
  CustomEndpointAdapter,
  CustomEndpointAdapterShape
>()("fhra/provider/Services/CustomEndpointAdapter") {}
