import { trace } from '@opentelemetry/api';
import { UIRouter } from 'ui-router-runtime';
import {
  DevtoolsSpanProcessor,
  OtelPlugin,
  type ObservableRouter,
  type OtelPluginOptions,
  type SpanSink,
} from 'ui-router-otel';

const router = new UIRouter();

const options: OtelPluginOptions = {
  tracer: trace.getTracer('fixture'),
  redaction: { params: ['id'], messages: false },
  timeResolves: true,
};

export const plugin: OtelPlugin = router.plugin(OtelPlugin, options);

export const observable: ObservableRouter = router;

const sink: SpanSink = { addSpan: () => {} };

export const processor: DevtoolsSpanProcessor = new DevtoolsSpanProcessor(
  () => sink,
);
