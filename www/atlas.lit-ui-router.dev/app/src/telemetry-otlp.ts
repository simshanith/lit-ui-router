import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { defaultResource, resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import type { UIRouter } from '@uirouter/core';
import { OtelPlugin } from 'ui-router-otel';
import type { OtlpTraces } from './telemetry.ts';

export const SERVICE_NAME = 'altitude-atlas';
/** The url params a span may carry: each names a sheet, a structure or a build, never a reader. */
export const SPAN_PARAMS = ['num', 'focus', 'build'];

/** Parses a `name=value,name=value` list; an entry with no name is skipped. */
export function parseHeaders(list = ''): Record<string, string> {
  return Object.fromEntries(
    list.split(',').flatMap((entry) => {
      const at = entry.indexOf('=');
      const name = entry.slice(0, at).trim();
      return at > 0 && name ? [[name, entry.slice(at + 1).trim()]] : [];
    }),
  );
}

/** One span per transition, batched to the receiver; the batch flushes when the page is hidden. */
export function exportSpans(router: UIRouter, target: OtlpTraces): void {
  const provider = new TracerProvider({
    resource: defaultResource().merge(resourceFromAttributes({ 'service.name': SERVICE_NAME })),
    spanProcessors: [
      new BatchSpanProcessor({
        exporter: new OTLPTraceExporter({
          url: target.endpoint,
          headers: parseHeaders(target.headers),
        }),
      }),
    ],
  });
  router.plugin(OtelPlugin, {
    tracer: provider.getTracer(SERVICE_NAME),
    // Error messages are free text, so spans that leave the page go without them.
    redaction: { params: SPAN_PARAMS, messages: false },
  });
  router.disposable({ dispose: () => void provider.shutdown() });
}
