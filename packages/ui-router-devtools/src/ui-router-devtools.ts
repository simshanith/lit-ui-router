import type { LitElement } from 'lit';
import type { ObservableRouter } from '@repo/router-events/observable-router';

import { DevtoolsPanel } from './element/panel.ts';
import type { Recorder } from './recorder.ts';
import type { Redaction, Session, SpanRecord } from './schema.ts';
import type { ViewLocator } from './views.ts';

/** A view of the panel's states: the Outline, the Map, the Timeline or the Views. */
export type DevtoolsView = 'outline' | 'map' | 'timeline' | 'views';

/** Chrome that `hide` takes away: the log and its transition strip, the inspector, the view path, the header's controls. */
export type DevtoolsChrome = 'log' | 'inspector' | 'path' | 'controls';

/** What the inspector shows: a state by name, or a transition by its number in the log. */
export type DevtoolsSelection =
  | {
      /** The state's full name, as `go()` takes it. */
      state: string;
    }
  | {
      /** The transition's number, as the log shows it. */
      tx: number;
    };

/** How {@link UIRouterDevtools.play} replays a session. */
export interface PlayOptions {
  /** How many times faster than recorded; 1 by default. */
  speed?: number;
  /** Starts again after a pause at the end, until `stop()`. */
  loop?: boolean;
}

/**
 * <code>&lt;ui-router-devtools&gt;</code>: a pill that opens a panel of the router's states, transitions and config, or
 * with `inline`, that panel in page flow.
 */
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
  /** In page flow, filling its host, with no pill: the panel's own size picks what it shows. The attribute is `inline`. */
  inline: boolean;
  /** The view shown. A panel opens on the first of `views`, else inline on the Map and fixed on the Outline. The attribute is `view`. */
  view: DevtoolsView | undefined;
  /** The Map's layout, `nested` boxes or the node-link `tree`; nested falls back to the tree below 560px. The attribute is `layout`. */
  layout: 'nested' | 'tree' | undefined;
  /** No Go buttons and no double-click navigation. The attribute is `readonly`. */
  readonly: boolean;
  /** Keeps the Map's layout and view-path choices in localStorage, which an inline panel does only with this set. The attribute is `persist`. */
  persist: boolean;
  /** The views offered, in order; unset offers all four. The attribute is `views`, the names separated by spaces. */
  views: readonly DevtoolsView[] | undefined;
  /** Chrome taken away, whatever the panel's size. The attribute is `hide`, the names separated by spaces. */
  hide: readonly DevtoolsChrome[];
  /** The level of the panel's section headings, 2 by default; their subsections go one deeper. The attribute is `heading-level`. */
  headingLevel: number;
  /** What the inspector shows; set it to select a state or a transition, which waits until the panel holds it. */
  selection: DevtoolsSelection | null;
  /** Replays `session` on its own clock in place of the live router; the promise settles at its end, or on `stop()`. */
  play(session: Session, options?: PlayOptions): Promise<void>;
  /** Stops a replay where it is. */
  stop(): void;
  /** Holds the panel, a live one at its newest transition and a replay at its playhead, while recording goes on. It never touches the router. */
  pause(): void;
  /** Goes on from `pause()`: a live panel back to the router, a replay from its playhead, or from its start once it has ended. An imported session stays as it is. */
  resume(): void;
  /** Shows the router as transition `tx` left it, pausing first; `tx` is its number in the log, and one whose events the recorder no longer holds, or that the log does not list, throws a `RangeError`. */
  seek(tx: number): void;
  /** Whether the panel is held, by `pause()` or `seek()`, at a replay's end or on an imported session. */
  readonly paused: boolean;
}

/** The `<ui-router-devtools>` class; `ui-router-devtools/define` registers it. */
export const UIRouterDevtools: {
  /** Creates an element; `document.createElement('ui-router-devtools')` does too once it is registered. */
  new (): UIRouterDevtools;
  /** The prototype every `<ui-router-devtools>` shares. */
  readonly prototype: UIRouterDevtools;
} = DevtoolsPanel;
