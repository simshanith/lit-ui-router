import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { defaultResource, resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor } from '@opentelemetry/sdk-trace';
import { SERVICE_NAME } from './telemetry-spans.ts';
import type { OtlpTraces } from './telemetry.ts';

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

/** A batching OTLP/HTTP span processor for the receiver, and the resource that names the app; the batch flushes when the page is hidden. */
export function otlpExport(target: OtlpTraces) {
  return {
    resource: defaultResource().merge(resourceFromAttributes({ 'service.name': SERVICE_NAME })),
    processor: new BatchSpanProcessor({
      exporter: new OTLPTraceExporter({
        url: target.endpoint,
        headers: parseHeaders(target.headers),
      }),
    }),
  };
}

export type OtlpExport = ReturnType<typeof otlpExport>;
