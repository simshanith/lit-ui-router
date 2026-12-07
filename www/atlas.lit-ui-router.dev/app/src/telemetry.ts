import type { UIRouter } from '@uirouter/core';
import { ARTIFACT } from './mode.ts';

/** The OTLP/HTTP receiver a staged page names before the app boots (generator/stage-site.mjs). */
export interface OtlpTraces {
  /** The traces URL, `/v1/traces` included. */
  endpoint: string;
  /** `name=value` pairs joined by commas, as in `OTEL_EXPORTER_OTLP_HEADERS`. */
  headers?: string;
}

declare global {
  var __OTLP_TRACES__: OtlpTraces | undefined;
}

/** Reports the router's transitions as spans when the page names a receiver; a page that names none loads nothing. */
export async function installTelemetry(router: UIRouter): Promise<void> {
  const target = globalThis.__OTLP_TRACES__;
  if (ARTIFACT || !target?.endpoint) return;
  // A chunk that fails to load costs the spans and never the boot.
  try {
    (await import('./telemetry-otlp.ts')).exportSpans(router, target);
  } catch (error) {
    console.warn('atlas: span export is off', error);
  }
}
