import type { LitElement } from 'lit';
import type { ObservableRouter } from '@repo/router-events/observable-router';

import { DevtoolsPanel } from './element/panel.ts';
import type { Recorder } from './recorder.ts';
import type { Redaction, Session, SpanRecord } from './schema.ts';
import type { ViewLocator } from './views.ts';

/** <code>&lt;ui-router-devtools&gt;</code>: a pill that opens a panel of the router's states, transitions and config. */
export interface UIRouterDevtools extends LitElement {
  /** The router to record. */
  router: ObservableRouter | undefined;
  /** How many transitions the log keeps; the attribute is `history`. */
  history: number;
  /** Time resolves by wrapping their `resolveFn`; read when the router attaches. The attribute is `time-resolves`. */
  timeResolves: boolean;
  /** What Export scrubs unless the panel's toggles say otherwise: param keys without their values and messages kept by default. */
  redaction: Redaction;
  /** The recorder behind the panel, for reporters that should share it. Set it, with `router`, to a recorder of that router to replay what it recorded before the panel loaded and then follow it; the panel never stops a recorder it was given. Unset, the panel records `router` itself. */
  recorder: Recorder | undefined;
  /** The session the panel shows, live or imported, scrubbed by `redaction`, which defaults to the element's. */
  session(redaction?: Partial<Redaction>): Session | undefined;
  /** Shows `session` instead of the live router until the panel's Live button is pressed. */
  importSession(session: Session): void;
  /** Spans from a tracer, which the Timeline joins to transitions; setting it replaces them all. It holds the latest 2000. */
  spans: readonly SpanRecord[];
  /** Adds a span, or replaces the one with its `spanId`: a span can be sent when it starts, without `endTime`, and again when it ends. */
  addSpan(span: SpanRecord): void;
  /** Finds a view's element on the page for the Views, such as `litViewLocator` from `ui-router-devtools/lit-ui-router`; without one the Views draw the router's data only. */
  viewLocator: ViewLocator | undefined;
}

/** The `<ui-router-devtools>` class; `ui-router-devtools/define` registers it. */
export const UIRouterDevtools: {
  /** Creates an element; `document.createElement('ui-router-devtools')` does too once it is registered. */
  new (): UIRouterDevtools;
  /** The prototype every `<ui-router-devtools>` shares. */
  readonly prototype: UIRouterDevtools;
} = DevtoolsPanel;
