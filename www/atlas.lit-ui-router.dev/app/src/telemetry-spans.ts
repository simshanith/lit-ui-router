import { TracerProvider } from '@opentelemetry/sdk-trace';
import type { UIRouter } from 'ui-router-runtime';
import { DevtoolsSpanProcessor, OtelPlugin } from 'ui-router-otel';
import type { SpanSink } from 'ui-router-otel';
import type { OtlpExport } from './telemetry-otlp.ts';

export const SERVICE_NAME = 'altitude-atlas';
/** The url params a span may carry: each names a sheet, a slice, a structure, a build or a city, never a reader. */
export const SPAN_PARAMS = ['slug', 'num', 'focus', 'build', 'city'];

/** One span per transition with its phases: to the devtools Timeline when a panel is up, and to `otlp` when given. */
export function reportSpans(
  router: UIRouter,
  sink: () => SpanSink | null | undefined,
  otlp?: OtlpExport,
): { dispose(): void } {
  const provider = new TracerProvider({
    ...(otlp && { resource: otlp.resource }),
    spanProcessors: [new DevtoolsSpanProcessor(sink), ...(otlp ? [otlp.processor] : [])],
  });
  const plugin = router.plugin(OtelPlugin, {
    tracer: provider.getTracer(SERVICE_NAME),
    // a span per resolve: the manifest and each sheet's fragment are the fetches a transition waits on
    timeResolves: true,
    // Error messages are free text, so spans that leave the page go without them.
    redaction: { params: SPAN_PARAMS, messages: !otlp },
  });
  return {
    dispose() {
      plugin.dispose();
      void provider.shutdown();
    },
  };
}
