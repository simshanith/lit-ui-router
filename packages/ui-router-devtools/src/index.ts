export { observe, type ObserveOptions } from '@repo/router-events';

export type {
  ObservableRouter,
  ObservableRouterPlugin,
} from '@repo/router-events/observable-router';

export { record, type Recorder, type RecordOptions } from './recorder.ts';

export { observedEdges, type EdgeOutcome, type ObservedEdge } from './edges.ts';

export { viewTree, type ViewLocator, type ViewNode } from './views.ts';

export {
  SCHEMA_VERSION,
  type ConfigEvent,
  type CurrentEvent,
  type EventBase,
  type InvalidEvent,
  type KnownPhase,
  type LocationInfo,
  type Outcome,
  type ParamInfo,
  type ParamValue,
  type Params,
  type Phase,
  type PhaseEvent,
  type Redaction,
  type ResolveEvent,
  type ResultEvent,
  type RouterEvent,
  type Scalar,
  type SchemaVersion,
  type Session,
  type Source,
  type SpanAttributeValue,
  type SpanRecord,
  type StateInfo,
  type StatesEvent,
  type TransitionEvent,
  type TransitionOptionsInfo,
  type ViewFill,
  type ViewInfo,
  type ViewsEvent,
} from './schema.ts';
