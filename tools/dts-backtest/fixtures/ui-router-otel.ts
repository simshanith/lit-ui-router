import { trace, type Tracer } from '@opentelemetry/api';
import { UIRouter } from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import {
  DevtoolsSpanProcessor,
  OtelPlugin,
  type OtelPluginOptions,
  type ProcessedSpan,
  type Redaction,
  type ReportOptions,
  type SpanRecord,
  type SpanSink,
} from 'ui-router-otel';

const router = new UIRouter();

const tracer: Tracer = trace.getTracer('fixture');

const redaction: Redaction = { params: ['id'], messages: false };

const reportOptions: ReportOptions = {
  redaction,
  includeIgnored: false,
};

const options: OtelPluginOptions = {
  ...reportOptions,
  tracer,
  timeResolves: true,
  activateResolveSpans: true,
  activateHookSpans: true,
  activateLazyLoadSpans: true,
};

const defaultOptions: OtelPluginOptions = {};

const plugin: OtelPlugin = router.plugin(OtelPlugin, options);

const defaultPlugin: OtelPlugin = router.plugin(OtelPlugin);

const directPlugin: OtelPlugin = new OtelPlugin(router);

const minimalPlugin: OtelPlugin = new OtelPlugin(router, defaultOptions);

const runtimeRouter = new RuntimeRouter();

export const runtimePlugin: OtelPlugin = runtimeRouter.plugin(
  OtelPlugin,
  options,
);

export const runtimeDefault: OtelPlugin = runtimeRouter.plugin(OtelPlugin);

export const runtimeDirect: OtelPlugin = new OtelPlugin(runtimeRouter);

export const dispose: () => void = () => {
  plugin.dispose();
  defaultPlugin.dispose();
  directPlugin.dispose();
  minimalPlugin.dispose();
};

const sink: SpanSink = { addSpan: (_span: SpanRecord) => {} };

const processor = new DevtoolsSpanProcessor(() => sink, { started: false });

export const onEnd: (span: ProcessedSpan) => void = (span) =>
  processor.onEnd(span);

export const shutdown: Promise<void> = processor.shutdown();
