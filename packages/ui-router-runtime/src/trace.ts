/**
 * The trace plugin: core's `Trace`, with its categories and console lines,
 * opt-in so headless bundles hold none of it.
 *
 * @module trace
 */

export { Category, Trace, tracePlugin } from './trace-plugin.ts';

export type {
  CategoryName,
  TraceCategory,
  TracePlugin,
  TracePluginOptions,
} from './trace-plugin.ts';
