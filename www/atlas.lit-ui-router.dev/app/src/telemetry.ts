import type { UIRouter } from 'ui-router-runtime';
import type { SpanSink } from 'ui-router-otel';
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

interface Spans {
  dispose(): void;
}

let sink: SpanSink | undefined;
let spans: Promise<Spans | undefined> | undefined;

const receiver = (): OtlpTraces | undefined => {
  const target = ARTIFACT ? undefined : globalThis.__OTLP_TRACES__;
  return target?.endpoint ? target : undefined;
};

// A chunk that fails to load costs the spans and never the boot.
async function load(router: UIRouter): Promise<Spans | undefined> {
  try {
    const target = receiver();
    const [{ reportSpans }, otlp] = await Promise.all([
      import('./telemetry-spans.ts'),
      target ? import('./telemetry-otlp.ts').then((module) => module.otlpExport(target)) : undefined,
    ]);
    return reportSpans(router, () => sink, otlp);
  } catch (error) {
    console.warn("atlas: the router's spans are off", error);
    return undefined;
  }
}

/** Names the devtools panel whose Timeline takes the spans, or none. */
export function setSpanSink(panel: SpanSink | undefined): void {
  sink = panel;
}

/** Reports the router's transitions as spans, to the panel and to the page's receiver when it names one. */
export async function startSpans(router: UIRouter): Promise<void> {
  spans ??= load(router);
  await spans;
}

/** Stops the spans unless a receiver still takes them. */
export async function stopSpans(): Promise<void> {
  if (receiver()) return;
  const running = spans;
  spans = undefined;
  (await running)?.dispose();
}

/** Before the boot: a page that names a receiver reports from its first transition; one that names none loads nothing. */
export async function installTelemetry(router: UIRouter): Promise<void> {
  if (receiver()) await startSpans(router);
}
