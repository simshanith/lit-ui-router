export { OtelPlugin, type OtelPluginOptions } from './plugin.ts';

export type {
  ObservableRouter,
  ObservableRouterPlugin,
} from '@repo/router-events/observable-router';

export type { ReportOptions } from './reporter.ts';

export {
  DevtoolsSpanProcessor,
  type DevtoolsSpanProcessorOptions,
  type ProcessedSpan,
  type SpanSink,
} from './processor.ts';

export type {
  Redaction,
  SpanAttributeValue,
  SpanRecord,
} from '@repo/router-events/schema';
