import {
  adoptStyles,
  html,
  LitElement,
  nothing,
  type CSSResult,
  type CSSResultGroup,
  type PropertyDeclarations,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import type { ObservableRouter } from '@repo/router-events/observable-router';
import type * as SessionSchema from '../session-schema.ts';
import { record, historyOf, type Recorder } from '../recorder.ts';
import {
  ancestorsOf,
  apply,
  bareName,
  childrenOf,
  durationOf,
  emptyModel,
  fold,
  originOf,
  type Model,
  type Tx,
} from '../fold.ts';
import { ms, resultLine, seq } from '../notation.ts';
import {
  defaultRedaction,
  redactionOf,
  redactSession,
} from '@repo/router-events/redaction';
import {
  SCHEMA_VERSION,
  type Params,
  type Redaction,
  type Session,
  type SpanRecord,
  type StateInfo,
  type ViewInfo,
} from '../schema.ts';
import { spansDuring, upsertSpan } from '../spans.ts';
import type { ViewLocator } from '../views.ts';
import type { WaterfallInput } from './waterfall.ts';
import {
  closeGlyph,
  depthClass,
  maxGlyph,
  minGlyph,
  pauseGlyph,
  resumeGlyph,
  statusGlyph,
  statusLabel,
  took,
  type Role,
  type Status,
} from './glyphs.ts';
import { styles } from './styles.ts';
import { logicalKey, renderOutline } from './tree.ts';
import type { NestedLayout } from './nested.ts';
import type { MapRow } from './layout.ts';
import type * as MapChunk from './map.ts';
import type { Metrics, Rung, Size } from './pack.ts';
import {
  hiddenOf,
  isStateView,
  STATE_VIEWS,
  tierOf,
  viewsOf,
  type Chrome,
  type StateView,
  type Tier,
} from './embed.ts';
import {
  replaySpan,
  sessionAt,
  startedBy,
  stopAt,
  type ReplaySpan,
} from './playback.ts';
import type * as SeekChunk from './seek.ts';
import type { DevtoolsSelection, PlayOptions } from '../ui-router-devtools.ts';
import type { Rect } from './route.ts';
import { placeBeside } from './popover.ts';
import type * as TimelineChunk from './timeline.ts';
import type { Room, View } from './viewport.ts';
import type * as ViewMapChunk from './viewmap.ts';
import { renderScrubber } from './scrubber.ts';
import { renderLog } from './log.ts';
import {
  renderRouterCard,
  renderStateInspector,
  renderTxInspector,
} from './inspector.ts';

export type Row = MapRow<StateInfo>;

type Inspect = 'none' | 'router' | 'state' | 'tx' | 'view';

type MapLayout = 'nested' | 'tree';

type MapModule = typeof MapChunk;

type TimelineModule = typeof TimelineChunk;

type ViewMapModule = typeof ViewMapChunk;

type SeekModule = typeof SeekChunk;

type SessionReader = typeof SessionSchema;

// What the panel shows in place of the live router.
interface Shown {
  /** An imported file, a replay from `play()`, or the live recording as it stood when it was paused. */
  kind: 'imported' | 'replay' | 'paused';
  /** The whole recording, the transitions it can be shown at, and which of them it is shown at. */
  source: Session;
  txs: readonly Tx[];
  stop: number;
  /** What the log lists from before the first stop, its events dropped by the recorder. */
  older: readonly Tx[];
  /** The recording as it stood there. */
  session: Session;
  model: Model;
}

// A replay's clock, kept once it ends or is stopped so that it can go on. It runs while it has a timer.
interface Replay extends ReplaySpan {
  speed: number;
  loop: boolean;
  /** Where the playhead is, on the session's clock. */
  at: number;
  began: number;
  timer?: ReturnType<typeof setTimeout> | undefined;
  folded?: { count: number; model: Model };
  done: () => void;
}

const SHOWN: Record<Shown['kind'], string> = {
  imported: 'Imported',
  replay: 'Replay',
  paused: 'Paused',
};

// Kept outside the recorder's ring buffer, so not counted as recorded events.
const SNAPSHOTS: ReadonlySet<string> = new Set([
  'config',
  'states',
  'current',
  'views',
]);

interface SessionFacts {
  routerId: string;
  /** Recorded events, snapshots aside. */
  events: number;
  dropped: number;
}

interface Notice {
  text: string;
  fault: boolean;
}

// What a chunk that did not load says, by the flag that records it.
const FAILED = {
  _mapFailed: 'The Map did not load. Switch views to retry.',
  _timelineFailed: 'The Timeline did not load. Switch views to retry.',
  _viewsFailed: 'The Views did not load. Switch views to retry.',
  _seekFailed: 'The step controls did not load. Pause again to retry.',
};

type Chunk = keyof typeof FAILED;

const HEADINGS: Record<StateView, string> = {
  outline: 'States',
  map: 'States',
  timeline: 'Timeline',
  views: 'Views',
};

let warned = false;

// The fixed pill and panel open through Popover; a page without it gets one warning and neither of them.
const hasPopover = (): boolean => {
  const has = 'popover' in HTMLElement.prototype;

  if (!has && !warned) {
    warned = true;
    console.warn(
      'ui-router-devtools: the panel is not shown, because this browser has no Popover support. It needs Chrome 123, Edge 123, Firefox 125 or Safari 17.5, or later.',
    );
  }

  return has;
};

/** Below this inline size the nested layout is the Outline with borders, so it is not offered. */
const NESTED_MIN_WIDTH = 560;

/** The room the dock's inspector popover takes beside the diagram: its inline size and a module either side. */
const ASIDE = 320;

const MARGIN = 12;

/** How far a press travels before it is a drag; `mapview.ts` pans past as much. */
const DRAG = 4;

// A replay's frame interval, as the live ticker's, and the pause before a loop starts again.
const FRAME = 100;

const LOOP_PAUSE = 1500;

// The panels following each router, in the order they attached; only the first announces its transitions.
const followers = new WeakMap<ObservableRouter, DevtoolsPanel[]>();

const checkVersion = (session: Session): void => {
  if (session.v !== SCHEMA_VERSION)
    throw new Error(
      `Unsupported session version ${String(session.v)}; expected ${String(SCHEMA_VERSION)}`,
    );
};

const isMapLayout = (value: string | null): value is MapLayout =>
  value === 'nested' || value === 'tree';

const LAYOUT_KEY = 'ui-router-devtools:map-layout';

// Storage can be blocked or throw; the preference is a convenience, so a failure is silent.
const storedLayout = (): MapLayout => {
  try {
    return localStorage.getItem(LAYOUT_KEY) === 'tree' ? 'tree' : 'nested';
  } catch {
    return 'nested';
  }
};

const storeLayout = (layout: MapLayout): void => {
  try {
    localStorage.setItem(LAYOUT_KEY, layout);
  } catch {
    // the choice still holds for this page
  }
};

const VIEWS_KEY = 'ui-router-devtools:map-views';

const storedViews = (): boolean => {
  try {
    return localStorage.getItem(VIEWS_KEY) !== 'off';
  } catch {
    return true;
  }
};

const storeViews = (shown: boolean): void => {
  try {
    localStorage.setItem(VIEWS_KEY, shown ? 'on' : 'off');
  } catch {
    // the choice still holds for this page
  }
};

const rectOf = (element: Element, origin: DOMRect): Rect => {
  const rect = element.getBoundingClientRect();

  return {
    x: Math.round(rect.x - origin.x),
    y: Math.round(rect.y - origin.y),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
};

// Where the popover may stand over the dock: clear of the header strip, with the seek row under it, and the transitions strip.
const popBounds = (origin: Size, row: number): Rect => ({
  x: 8,
  y: 34 + row,
  width: origin.width - 16,
  height: origin.height - 70 - row,
});

const elide = (name: string): string => {
  if (name.length <= 28) return name;

  return `…${name.split('.').slice(-2).join('.')}`;
};

// The element behind `<ui-router-devtools>`; `_` members are for the render modules beside it, never public.
export class DevtoolsPanel extends LitElement {
  static styles: CSSResultGroup = styles;

  static properties: PropertyDeclarations = {
    router: { attribute: false },
    history: { type: Number },
    timeResolves: { type: Boolean, attribute: 'time-resolves' },
    redaction: { attribute: false },
    viewLocator: { attribute: false },
    inline: { type: Boolean, reflect: true },
    view: {
      converter: {
        fromAttribute: (v: string | null) => (isStateView(v) ? v : undefined),
      },
    },
    layout: {
      converter: {
        fromAttribute: (v: string | null) => (isMapLayout(v) ? v : undefined),
      },
    },
    readonly: { type: Boolean },
    persist: { type: Boolean },
    views: { converter: { fromAttribute: viewsOf } },
    hide: { converter: { fromAttribute: hiddenOf } },
    headingLevel: { type: Number, attribute: 'heading-level' },
    // Its own accessor reads and sets it; declared so a value set before upgrade replays through that setter.
    selection: { attribute: false, noAccessor: true },
    _label: { attribute: 'aria-label' },
    _panelSize: { state: true },
    _live: { state: true },
    _imported: { state: true },
    _tab: { state: true },
    _view: { state: true },
    _layoutPref: { state: true },
    _mapViews: { state: true },
    _pathFocus: { state: true },
    _max: { state: true },
    _mapSize: { state: true },
    _mapOpen: { state: true },
    _mapFailed: { state: true },
    _mapPan: { state: true },
    _mapZoom: { state: true },
    _selectedTx: { state: true },
    _previewTx: { state: true },
    _selectedState: { state: true },
    _inspect: { state: true },
    _focusState: { state: true },
    _collapsed: { state: true },
    _announcement: { state: true },
    _copied: { state: true },
    _now: { state: true },
    _keepValues: { state: true },
    _keepMessages: { state: true },
    _notice: { state: true },
    _timelineFailed: { state: true },
    _timelineFocus: { state: true },
    _timelineSelected: { state: true },
    _timelineCollapsed: { state: true },
    _spanCount: { state: true },
    _viewsFailed: { state: true },
    _seekFailed: { state: true },
    _viewFocus: { state: true },
    _viewSelected: { state: true },
  };

  declare router: ObservableRouter | undefined;
  declare history: number;
  /** Time resolves by wrapping their `resolveFn`; read when the router attaches. */
  declare timeResolves: boolean;
  declare redaction: Redaction;
  /** Finds a view's element on the page, for the Views; a renderer's subpath supplies it. */
  declare viewLocator: ViewLocator | undefined;
  /** In page flow, filling its host, with no pill; the panel's own size picks what it shows. */
  declare inline: boolean;
  /** The view shown; a panel opens on the first of `views`, else inline on the Map and fixed on the Outline. */
  declare view: StateView | undefined;
  /** The Map's layout: nested boxes or the node-link tree. */
  declare layout: MapLayout | undefined;
  /** Leaves the router alone: no Go buttons and no double-click navigation. */
  declare readonly: boolean;
  /** Keeps the Map's layout and view-path choices in localStorage; an inline panel keeps them only with this set. */
  declare persist: boolean;
  /** The views offered, in order; unset offers all four. */
  declare views: readonly StateView[] | undefined;
  /** Chrome taken away: the log, the inspector, the view path, the header's controls. */
  declare hide: readonly Chrome[];
  /** The level of the panel's section headings; their subsections go one deeper. */
  declare headingLevel: number;
  // The host's `aria-label`, which names the panel's region.
  declare _label: string | null;
  // The panel's content box, which its container queries read too.
  declare _panelSize: Size;
  // A selection set from outside, held until the model has what it names.
  #pending: DevtoolsSelection | null | undefined;
  // The last selection set from outside, which a replay keeps.
  #chosen: DevtoolsSelection | null = null;
  #replay: Replay | undefined;
  #fresh = 0;
  #panelResize: ResizeObserver | undefined;
  #panelObserved: Element | null = null;
  declare _live: Model;
  declare _imported: Shown | null;
  declare _tab: 'tree' | 'log';
  declare _view: StateView;
  declare _layoutPref: MapLayout;
  // The viewer's choice to draw the view path under the Map.
  declare _mapViews: boolean;
  // The view path's item that takes Tab, by its key.
  declare _pathFocus: string | null;
  declare _max: boolean;
  declare _mapSize: Size;
  declare _mapOpen: ReadonlyMap<string, boolean>;
  // The Map's chunk failed to load; choosing the Map view again retries it.
  declare _mapFailed: boolean;
  // Where the Map was panned to, and the type step it was zoomed to; `null` is the fitted view.
  declare _mapPan: View | null;
  declare _mapZoom: number | null;
  declare _selectedTx: number | null;
  declare _previewTx: number | null;
  declare _selectedState: string | null;
  declare _inspect: Inspect;
  declare _focusState: string | null;
  /** The nested Map box the last first click landed on, for the double-click that click may start. */
  _pressed: string | null = null;
  declare _collapsed: ReadonlySet<string>;
  declare _announcement: string;
  // Which inspector copy button shows its check; it clears after a moment.
  declare _copied: string | null;
  declare _now: number;
  // Export's toggles, reset from `redaction` whenever it is set.
  declare _keepValues: boolean;
  declare _keepMessages: boolean;
  declare _notice: Notice | null;
  // The Timeline's chunk failed to load; choosing the Timeline again retries it.
  declare _timelineFailed: boolean;
  // The Timeline row with the roving tab stop, the one whose details show, and the rows closed by hand.
  declare _timelineFocus: string | null;
  declare _timelineSelected: string | null;
  declare _timelineCollapsed: ReadonlySet<string>;
  // Bumped by every span added, so the Timeline redraws.
  declare _spanCount: number;
  // The Views' chunk failed to load; choosing the Views again retries it.
  declare _viewsFailed: boolean;
  // The seek row's chunk failed to load; holding the panel again retries it.
  declare _seekFailed: boolean;
  // The view with the roving tab stop, and the one whose details show, by the renderer's view id.
  declare _viewFocus: number | null;
  declare _viewSelected: number | null;

  _mapWidths: Map<string, number> = new Map();
  _moveFocus = false;
  _copiedTimer: ReturnType<typeof setTimeout> | undefined;
  // The validator loads on first import, so a panel that never imports does not pay for it; a spec swaps it to fail the load.
  _importReader = (): Promise<SessionReader> => import('../session-schema.ts');
  // Loads the Map's chunk; a spec swaps it to fail the load.
  _importMap = (): Promise<MapModule> => import('./map.ts');
  // Loads the Timeline's chunk; a spec swaps it to fail the load.
  _importTimeline = (): Promise<TimelineModule> => import('./timeline.ts');
  // The Timeline's waterfall and its render, loaded on first use of the Timeline view.
  _timeline: TimelineModule | undefined;
  // Loads the Views' chunk; a spec swaps it to fail the load.
  _importViews = (): Promise<ViewMapModule> => import('./viewmap.ts');
  _viewMap: ViewMapModule | undefined;
  // Loads the seek row's chunk; a spec swaps it to fail the load.
  _importSeek = (): Promise<SeekModule> => import('./seek.ts');
  #seekRow: SeekModule | undefined;
  #wasHeld = false;
  // The chunks on their way.
  readonly #loading = new Set<Chunk>();
  // The state whose view path a view was selected from, which the path keeps drawing while the view is selected.
  #pathFrom: string | null = null;
  // The states the selection was last checked against; a registration or a lazy load replaces the list.
  #statesSeen: Model['states'] | undefined;
  // The view path's item that had focus before an update, kept while a re-render that removed it leaves none.
  #pathFocused: Element | null = null;
  // The view under the pointer, and the one the locator last marked on the page.
  #pointedView: number | null = null;
  #markedView: ViewInfo | null = null;
  readonly #adopted = new Set<CSSResult>();
  // Spans from a tracer, by span id, oldest first.
  #spans = new Map<string, SpanRecord>();
  // The fit ladder's last rung, for its hysteresis.
  _rung: Rung | undefined;
  // The Map's layouts and edge router, loaded on first use of the Map tab.
  _map: MapModule | undefined;
  // What the Map last drew, and where its states were before a change to it.
  #geometry: readonly unknown[] = [];
  #before: Map<string, DOMRect> | null = null;
  // The layout last drawn, and whether the view was last moved by hand, which is not animated.
  #layout: NestedLayout | null = null;
  #direct = false;
  readonly #onWheel = {
    handleEvent: (event: WheelEvent) => this._map?.wheelPan(this, event),
    passive: false,
  };
  // The Map's type step, and whether the last change to the Map changed it.
  #step: Metrics | undefined;
  #resized = false;
  #resize: ResizeObserver | undefined;
  #observed: Element | null = null;
  #recorder: Recorder | undefined;
  // A recorder set from outside, which the panel uses for `router` and never stops.
  #given: Recorder | undefined;
  #owned = false;
  #givenChanged = false;
  #attached: ObservableRouter | undefined;
  // The panels on this panel's router, shared with them; the first announces.
  #followed: DevtoolsPanel[] = [];
  #unsubscribe: (() => void) | undefined;
  #ticker: ReturnType<typeof setInterval> | undefined;
  // The scrubber and newest tick last scrolled to, so a render that adds no transition leaves the strip be.
  #newestTick: { ticks: Element; id: number | undefined } | undefined;
  // Where the last press on the Map began, so a click that ends a drag is told from one that does not.
  #press: { x: number; y: number } | undefined;

  constructor() {
    super();
    this.history = 500;
    this.timeResolves = false;
    this.inline = false;
    this.readonly = false;
    this.persist = false;
    this.hide = [];
    this.headingLevel = 2;
    this._label = null;
    this._panelSize = { width: 0, height: 0 };
    this.redaction = defaultRedaction();
    this._live = emptyModel();
    this._imported = null;
    this._tab = 'tree';
    this._view = 'outline';
    this._layoutPref = storedLayout();
    this._mapViews = storedViews();
    this._pathFocus = null;
    this._max = false;
    this._mapSize = { width: 0, height: 0 };
    this._mapFailed = false;
    this._mapOpen = new Map();
    this._mapPan = null;
    this._mapZoom = null;
    this._inspect = 'none';
    this.#resetSelection();
    this._collapsed = new Set();
    this._announcement = '';
    this._copied = null;
    this._now = performance.now();
    this._notice = null;
    this._timelineFailed = false;
    this._timelineCollapsed = new Set();
    this._spanCount = 0;
    this._viewsFailed = false;
    this._seekFailed = false;
  }

  // The recorder behind the panel, for reporters that should share it; one set here is replayed, then followed.
  get recorder(): Recorder | undefined {
    return this.#recorder ?? this.#given;
  }

  // The getter prefers the attached recorder, so a change is flagged here rather than through Lit's old-value comparison.
  set recorder(recorder: Recorder | undefined) {
    if (recorder === this.#given) return;
    this.#given = recorder;
    this.#givenChanged = true;
    this.requestUpdate();
  }

  /** Spans from a tracer, for the Timeline; setting it replaces them all. */
  get spans(): readonly SpanRecord[] {
    return [...this.#spans.values()];
  }

  set spans(spans: readonly SpanRecord[]) {
    this.#spans = new Map();

    for (const span of spans) upsertSpan(this.#spans, span);
    this._spanCount += 1;
  }

  /** Adds a span, or replaces the one with its `spanId`, so a started span is sent again when it ends. */
  addSpan(span: SpanRecord): void {
    upsertSpan(this.#spans, span);
    this._spanCount += 1;
  }

  // The spans the Timeline joins: an imported session's own, else the ones given to the panel.
  _spanList(): readonly SpanRecord[] {
    return this._imported ? (this._imported.session.spans ?? []) : this.spans;
  }

  // The epoch time of the event clock's zero.
  get _timeOrigin(): number {
    return this._imported?.session.timeOrigin ?? performance.timeOrigin;
  }

  _timelineInput(): Omit<WaterfallInput, 'tx'> {
    const model = this._model;

    return {
      txs: model.txs,
      states: model.states,
      clock: this._clock,
      timeResolves: this._imported?.session.timeResolves ?? this.timeResolves,
      spans: this._spanList(),
      timeOrigin: this._timeOrigin,
    };
  }

  get _model(): Model {
    return this._imported?.model ?? this._live;
  }

  // An imported session's clock stops at its export, so a transition running then ends there.
  get _clock(): number {
    return this._imported?.session.t ?? this._now;
  }

  connectedCallback(): void {
    super.connectedCallback();

    // Firefox and WebKit keep the media rules a shared sheet matched while no adopter was connected; resetting its media re-evaluates them.
    for (const sheet of this.shadowRoot?.adoptedStyleSheets ?? [])
      sheet.media.mediaText = String(sheet.media);

    if (this.router && !this.#recorder) this.#attach(this.router);

    // Removal from the document closes every popover; a reconnected element shows its pill again.
    if (this.hasUpdated && !this.inline) this.#pill?.showPopover();

    // Disconnecting dropped the size observers, which an update attaches again.
    if (this.hasUpdated) this.requestUpdate();
  }

  disconnectedCallback(): void {
    super.disconnectedCallback();
    this.#mark(null);
    this.#detach();
    this.#resize?.disconnect();
    this.#observed = null;
    this.#panelResize?.disconnect();
    this.#panelObserved = null;
    this.stop();
  }

  get #persists(): boolean {
    return !this.inline || this.persist;
  }

  // The views offered, in order.
  get #offered(): readonly StateView[] {
    return this.views?.length ? this.views : STATE_VIEWS;
  }

  _hides(chrome: Chrome): boolean {
    return this.hide.includes(chrome);
  }

  // The first update knows the attributes: where the panel opens, and whether stored choices apply.
  // Attributes are known only now; the constructor's stored choices hold unless the panel keeps none.
  #start() {
    if (!this.#persists) {
      this._layoutPref = 'nested';
      this._mapViews = true;
    }

    if (this.layout) this._layoutPref = this.layout;

    const opening = this.view ?? this.views?.[0] ?? (this.inline && 'map');

    if (opening) this._view = opening;
  }

  #applyOptions(changed: PropertyValues<this>) {
    if (this.inline) this._max = false;

    if (!this.hasUpdated) this.#start();
    else {
      if (changed.has('view') && this.view) this._view = this.view;

      if (changed.has('layout') && this.layout) this._layoutPref = this.layout;
    }

    const offered = this.#offered;

    if (!offered.includes(this._view)) this._view = offered[0];

    if (this._hides('log') && this._tab === 'log') this._tab = 'tree';

    if (this._hides('inspector') && this._inspect === 'router')
      this._inspect = 'none';
  }

  protected willUpdate(changed: PropertyValues<this>): void {
    this.#applyOptions(changed);

    if (changed.has('redaction')) {
      this._keepValues = this.redaction.params === 'all';
      this._keepMessages = this.redaction.messages;
    }

    const given = this.#givenChanged;
    this.#givenChanged = false;

    if ((changed.has('router') || given) && this.#stale()) {
      this.#detach();
      this._live = emptyModel();
      this.#resetSelection();

      if (this.router && this.isConnected) this.#attach(this.router);
    }

    this.#followGoneStates();
    this.#applySelection();
    this.#forgetGoneViews();
    this.#dropStrandedView();
    this.#loadViews(changed);
    this.#followMap(changed);
    this.#syncTicker();
  }

  // Durations of a live transition tick while it runs, and on the Timeline so do the spans still running.
  #syncTicker() {
    const running =
      Boolean(this.#recorder) &&
      !this._imported &&
      (this._live.txs.some((tx) => !tx.result) ||
        (this._view === 'timeline' &&
          this.spans.some((span) => span.endTime === undefined)));

    if (running && !this.#ticker)
      this.#ticker = setInterval(() => (this._now = performance.now()), 100);

    if (!running && this.#ticker) {
      clearInterval(this.#ticker);
      this.#ticker = undefined;
    }
  }

  // The Map, the Timeline, the Views and the seek row load on first use; a failed load retries when the view, the view path or Pause is chosen again.
  #loadViews(changed: PropertyValues<this>) {
    const retry = changed.has('_view') || changed.has('_mapViews');

    this.#load(
      this._view === 'map' && !this._map,
      '_mapFailed',
      retry,
      this._importMap,
      (map) => (this._map = map),
    );

    this.#load(
      this._view === 'timeline' && !this._timeline,
      '_timelineFailed',
      retry,
      this._importTimeline,
      (timeline) => {
        this._timeline = timeline;
        this.#adopt(timeline.timelineStyles);
      },
    );

    // The Map draws the view path under it, so it loads the views too.
    this.#load(
      !this._viewMap &&
        (this._view === 'views' ||
          (this._view === 'map' && this._mapViews && this.#holdsViews())),
      '_viewsFailed',
      retry,
      this._importViews,
      (views) => {
        this._viewMap = views;
        this.#adopt(views.viewMapStyles);
      },
    );

    const held = this._heldWithControls();
    const again = held && !this.#wasHeld;

    this.#wasHeld = held;
    this.#load(
      held && !this.#seekRow,
      '_seekFailed',
      again,
      this._importSeek,
      (seek) => {
        this.#seekRow = seek;
        this.#adopt(seek.seekStyles);
      },
    );
  }

  #load<M>(
    wanted: boolean,
    failed: Chunk,
    retry: boolean,
    load: () => Promise<M>,
    use: (module: M) => void,
  ) {
    if (!wanted || this.#loading.has(failed) || (this[failed] && !retry))
      return;

    const text = FAILED[failed];

    this.#loading.add(failed);
    this[failed] = false;

    if (this._announcement === text) this._announcement = '';

    void load().then(
      (module) => {
        this.#loading.delete(failed);
        use(module);
        this.requestUpdate();
      },
      () => {
        this.#loading.delete(failed);
        this[failed] = true;
        this._announcement = text;
      },
    );
  }

  // A chunk's own rules join the panel's and those of chunks loaded before it; lit falls back to style elements where sheets cannot be adopted.
  #adopt(styles: CSSResult) {
    this.#adopted.add(styles);
    // SAFETY: a LitElement renders into its open shadow root unless createRenderRoot is overridden, and this one's is not
    adoptStyles(this.renderRoot as ShadowRoot, [
      ...DevtoolsPanel.elementStyles,
      ...this.#adopted,
    ]);
  }

  // A panned view follows its layout: a zoom holds the middle of the room still, and a re-pack the focused box.
  #followMap(changed: PropertyValues<this>) {
    const nested = this._view === 'map' ? this._nested() : null;
    const last = this.#layout;
    const pan = this._mapPan;

    this.#layout = nested;

    if (!nested || !this._map) return;

    if (pan && last && last !== nested)
      this._mapPan = changed.has('_mapZoom')
        ? this._map.zoomView(
            pan,
            last.placed,
            nested.placed,
            this._room(nested),
          )
        : this.#anchored(pan, last, nested);

    // Focus moved by the keyboard or from the inspector brings its box into view.
    if (this._moveFocus && this._focusState)
      this._reveal(nested, this._focusState);
  }

  #anchored(pan: View, last: NestedLayout, nested: NestedLayout): View {
    const name = this._focusState ?? this._selectedState ?? '';
    const was = last.rects.get(name);
    const now = nested.rects.get(name);

    return was && now
      ? { x: pan.x + was.x - now.x, y: pan.y + was.y - now.y }
      : pan;
  }

  // A re-pack can move the focused box to another row, which rebuilds it; focus then returns to the same state.
  protected update(changed: PropertyValues<this>): void {
    const focused = this.shadowRoot?.activeElement;

    if (focused?.matches('.box > .head')) this._moveFocus = true;

    // A path drawn between snapshots can have no items; focus its removal dropped is still the path's.
    const dropped =
      !focused &&
      document.activeElement === document.body &&
      this.#pathFocused?.isConnected === false;

    if (!dropped) this.#pathFocused = focused?.closest('.vp') ? focused : null;

    this.#before = this.#mapMoved() ? this._map!.measureMovers(this) : null;
    super.update(changed);
  }

  // The Map's drawing changes with its view, its layout and the panel's size; anything else leaves boxes where they are.
  #mapMoved(): boolean {
    const nested = this._view === 'map' ? this._nested() : null;
    const geometry = this.#drawnGeometry(nested);
    const direct = this.#direct;

    const moved =
      geometry.length !== this.#geometry.length ||
      geometry.some((part, index) => part !== this.#geometry[index]);

    const drawn = this.#geometry.length > 0;

    this.#direct = false;
    this.#geometry = geometry;
    this.#resized = Boolean(
      this.#step && nested && this.#step !== nested.metrics,
    );
    this.#step = nested?.metrics;

    return (
      moved &&
      drawn &&
      !direct &&
      geometry.length > 0 &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    );
  }

  #drawnGeometry(nested: NestedLayout | null): readonly unknown[] {
    if (this._view !== 'map' || !this._map || !this._mapSize.width) return [];

    const view = nested && this._viewOf(nested);

    return [nested?.placed ?? this._layoutPref, this._maxed, view?.x, view?.y];
  }

  protected firstUpdated(): void {
    if (this.isConnected && !this.inline) this.#pill?.showPopover();
  }

  protected updated(changed: PropertyValues<this>): void {
    // A panel leaving page flow shows its pill, as a fixed one does on its first update.
    if (changed.get('inline') && this.isConnected && !this.inline)
      this.#pill?.showPopover();

    this.#observePanel();
    this.#observeMap();
    this.#markPointed();

    if (this._view === 'views') this._viewMap?.measureViewMap(this);
    this.#measureMap();
    this.#placePopover();
    this.#showTick();

    if (this.#before) this._map?.flip(this, this.#before, this.#resized);
    this.#before = null;

    this.#keepPathFocus();

    if (!this._moveFocus) return;
    this._moveFocus = false;
    this.renderRoot
      .querySelector<HTMLElement>('[role="treeitem"][tabindex="0"]')
      ?.focus();
  }

  // Focus in the view path stays there when a re-render replaces its items, on the path's tab stop.
  #keepPathFocus() {
    if (!this.#pathFocused) return;

    if (!this._pathShown()) {
      this.#pathFocused = null;

      return;
    }

    const stop =
      this.renderRoot.querySelector<HTMLElement>('.vp [tabindex="0"]');

    if (!stop) return;

    this.#pathFocused = stop;

    if (this.shadowRoot?.activeElement !== stop) stop.focus();
  }

  // The nested Map packs for the Map viewport, and the Views for the area beside their details, so that content box is observed.
  #observeMap() {
    const scroller = this.renderRoot.querySelector('.map-scroll, .vm-main');

    if (scroller === this.#observed) return;

    this.#resize ??= new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height);

      if (width !== this._mapSize.width || height !== this._mapSize.height)
        this._mapSize = { width, height };
    });
    this.#resize.disconnect();
    this.#observed = scroller;

    if (scroller) this.#resize.observe(scroller);
  }

  // The size tier follows the panel's content box, as its container queries do.
  #observePanel() {
    const panel = this.#panel;

    if (!panel || panel === this.#panelObserved) return;

    this.#panelResize ??= new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;

      if (width !== this._panelSize.width || height !== this._panelSize.height)
        this._panelSize = { width, height };
    });
    this.#panelResize.disconnect();
    this.#panelObserved = panel;
    this.#panelResize.observe(panel);
  }

  /** What the panel's size makes room for, as its container queries decide it. */
  get _tier(): Tier {
    return tierOf(this._panelSize);
  }

  // The drawing over the full log and inspector: maximised by hand, or a panel tall and wide enough to lay out so.
  get _maxed(): boolean {
    return this._max || this._tier === 'full';
  }

  // The popover sits beside the selection, on the side that covers least of the drawn edges and the boxes they end at.
  #placePopover() {
    const panel = this.#panel;
    const popover = this.renderRoot.querySelector('.inspector-pane');

    if (!panel || !popover || this._view !== 'map' || this._maxed) return;

    const origin = panel.getBoundingClientRect();

    const place =
      this._inspect === 'view'
        ? this.#viewPlace(popover.getBoundingClientRect(), origin)
        : this.#anchoredPlace(popover, origin);

    if (!place) return;

    panel.style.setProperty('--uird-pop-x', `${place.x}px`);
    panel.style.setProperty('--uird-pop-y', `${place.y}px`);
  }

  get #rowSize(): number {
    return (
      this.renderRoot.querySelector<HTMLElement>('.seek')?.offsetHeight ?? 0
    );
  }

  #anchoredPlace(popover: Element, origin: DOMRect) {
    const root = this.renderRoot.querySelector<HTMLElement>('.nested');
    const nested = root && this._nested();

    const marked = [
      ...this.renderRoot.querySelectorAll('.map-node.anchor, .brand.anchor'),
    ].at(-1);

    // The diagram's place in the panel as drawn, its viewport's translation included.
    const drawn = root?.getBoundingClientRect();

    const at = drawn
      ? { x: drawn.x - origin.x, y: drawn.y - origin.y }
      : { x: 0, y: 0 };

    const inPanel = <R extends Rect>(rect: R): R => ({
      ...rect,
      x: rect.x + at.x,
      y: rect.y + at.y,
    });

    const box = nested && this._map?.anchorRect(this, nested);
    const anchor = box ? inPanel(box) : marked && rectOf(marked, origin);

    if (!anchor) return undefined;

    return this.#popoverPlace(
      anchor,
      popover.getBoundingClientRect(),
      origin,
      nested && box ? { nested, at } : undefined,
    );
  }

  // A view is selected from the path under the Map, and its popover stands beside its item, off the other items.
  #viewPlace(size: Size, origin: DOMRect) {
    const item = this.renderRoot.querySelector('.vp-chip[aria-pressed="true"]');

    if (!item) return undefined;

    const anchor = rectOf(item, origin);

    return placeBeside(anchor, size, popBounds(origin, this.#rowSize), [
      { ...anchor, weight: 1000 },
      ...this.#chips(origin),
    ]);
  }

  // The view path's items, which a popover keeps off where it can.
  #chips(origin: DOMRect) {
    return [...this.renderRoot.querySelectorAll('.vp-chip')].map((chip) => ({
      ...rectOf(chip, origin),
      weight: 1,
    }));
  }

  // The popover's own column, at the end of the dock.
  #besidePlace(size: Size, origin: Size) {
    const rtl = getComputedStyle(this).direction === 'rtl';

    return {
      x: rtl ? MARGIN : origin.width - MARGIN - size.width,
      y: 38 + this.#rowSize,
    };
  }

  // Beside the diagram the popover has a column of its own; over it, it takes the place that covers least.
  #popoverPlace(
    anchor: Rect,
    size: Size,
    origin: DOMRect,
    map?: { nested: NestedLayout; at: { x: number; y: number } },
  ) {
    const bounds = popBounds(origin, this.#rowSize);

    if (!map) return placeBeside(anchor, size, bounds);

    if (this._beside(map.nested)) return this.#besidePlace(size, origin);

    const clear = this._map?.keepClear(this, map.nested) ?? [];

    return placeBeside(anchor, size, bounds, [
      { ...anchor, weight: 1000 },
      ...clear.map((rect) => ({
        ...rect,
        x: rect.x + map.at.x,
        y: rect.y + map.at.y,
      })),
      ...this.#chips(origin),
    ]);
  }

  // The scrubber keeps the selected transition in view, else scrolls to a newest one that is new.
  #showTick() {
    const ticks = this.renderRoot.querySelector<HTMLElement>('.ticks');
    const tick = ticks?.querySelector<HTMLElement>('.tick.on');

    if (!ticks) return;

    if (!tick) {
      const id = this._model.txs.at(-1)?.id;
      const seen = this.#newestTick;

      // A hidden strip cannot scroll, so its newest tick stays unseen until it shows.
      if (!ticks.clientWidth || (seen?.ticks === ticks && seen.id === id))
        return;

      this.#newestTick = { ticks, id };
      ticks.scrollLeft =
        ticks.scrollWidth * (ticks.matches(':dir(rtl)') ? -1 : 1);

      return;
    }

    const box = ticks.getBoundingClientRect();
    const rect = tick.getBoundingClientRect();

    if (rect.left < box.left) ticks.scrollLeft -= box.left - rect.left;
    else if (rect.right > box.right) ticks.scrollLeft += rect.right - box.right;
  }

  // Map columns and edge starts follow rendered label widths; a changed width re-renders once.
  #measureMap() {
    let changed = false;

    for (const node of this.renderRoot.querySelectorAll<HTMLElement>(
      '.map-node',
    )) {
      const name = node.dataset.name!;
      const width = Math.ceil(node.getBoundingClientRect().width);

      if (width && this._mapWidths.get(name) !== width) {
        this._mapWidths.set(name, width);
        changed = true;
      }
    }

    if (changed) this.requestUpdate();
  }

  get #pill() {
    return this.renderRoot.querySelector<HTMLElement>('.pill');
  }

  get #panel() {
    return this.renderRoot.querySelector<HTMLElement>('.panel');
  }

  // A selected or focused state the registry no longer has gives way to the state a lazy load put in its place, `name`
  // for `name.**`; with none in its place, the selection clears and the inspector with it.
  #followGoneStates() {
    const { states } = this._model;

    if (states === this.#statesSeen) return;

    this.#statesSeen = states;

    const names = new Set(states.map((state) => state.name));

    const follow = (name: string | null) => {
      if (name === null || names.has(name)) return name;

      const loaded = bareName(name);

      return names.has(loaded) ? loaded : null;
    };

    this._focusState = follow(this._focusState);
    this.#pathFrom = follow(this.#pathFrom);

    const selected = follow(this._selectedState);

    if (selected === this._selectedState) return;

    this._selectedState = selected;

    if (selected === null && this._inspect === 'state') this._inspect = 'none';
  }

  /** What the inspector shows; set it to select a state or a transition, which waits until the panel has it. */
  get selection(): DevtoolsSelection | null {
    if (this.#pending !== undefined) return this.#pending;

    if (this._inspect === 'state' && this._selectedState !== null)
      return { state: this._selectedState };

    return this._inspect === 'tx' && this._selectedTx !== null
      ? { tx: this._selectedTx }
      : null;
  }

  set selection(selection: DevtoolsSelection | null) {
    this.#chosen = selection;
    this.#pending = selection;
    this.requestUpdate();
  }

  // A selection set from outside applies once the model holds the state or transition it names.
  #applySelection() {
    const pending = this.#pending;

    if (pending === undefined) return;

    if (pending === null) this._clearSelection();
    else if ('state' in pending) {
      if (!this._model.states.some((state) => state.name === pending.state))
        return;
      this.#selectState(pending.state);
    } else {
      if (!this._tx(pending.tx)) return;
      this._selectTx(pending.tx);
    }

    this.#pending = undefined;
  }

  #resetSelection() {
    this._selectedTx = null;
    this._previewTx = null;
    this._selectedState = null;
    this._focusState = null;
    this._timelineFocus = null;
    this._timelineSelected = null;
    this._viewFocus = null;
    this._viewSelected = null;

    if (this._inspect !== 'router') this._inspect = 'none';
  }

  // Attached to another router than `router`, or to another recorder than the one given.
  #stale(): boolean {
    return (
      this.#attached !== this.router ||
      (this.#attached !== undefined &&
        (this.#given ? this.#recorder !== this.#given : !this.#owned))
    );
  }

  #attach(router: ObservableRouter) {
    this.#attached = router;

    const followed = followers.get(router) ?? [];

    followers.set(router, followed);
    followed.push(this);
    this.#followed = followed;

    const recorder =
      this.#given ??
      record(router, {
        limit: this.history * 40,
        timeResolves: this.timeResolves,
      });

    this.#recorder = recorder;
    this.#owned = recorder !== this.#given;
    this._live = this.#kept(fold(recorder.session({ params: 'all' }).events));
    this.#unsubscribe = recorder.subscribe((event) => {
      this._live = this.#kept(apply(this._live, event));

      if (startedBy(event) !== undefined) this.#fresh += 1;

      if (event.type === 'result' || event.type === 'invalid')
        this.#announce(event.type === 'result' ? event.id : -event.seq);
    });
  }

  // The latest `history` transitions of the model.
  #kept(model: Model): Model {
    return model.txs.length > this.history
      ? { ...model, txs: model.txs.slice(-this.history) }
      : model;
  }

  #detach() {
    const router = this.#attached;

    // A held recording belongs to the recorder that made it.
    if (this._imported?.kind === 'paused') this._imported = null;

    if (router) this.#followed.splice(this.#followed.indexOf(this), 1);
    this.#followed = [];

    this.#unsubscribe?.();

    if (this.#owned) this.#recorder?.stop();
    this.#recorder = undefined;
    this.#owned = false;
    this.#attached = undefined;
    this.#unsubscribe = undefined;
    clearInterval(this.#ticker);
    this.#ticker = undefined;
  }

  _tx(id: number | null | undefined): Tx | undefined {
    return id == null ? undefined : this._model.txs.find((tx) => tx.id === id);
  }

  _origin(tx: Tx): Tx | undefined {
    return originOf(this._model.txs, tx);
  }

  _duration(tx: Tx): number {
    return durationOf(this._model.txs, tx, this._clock);
  }

  #announce(id: number) {
    if (this._imported || this.#followed[0] !== this) return;
    const tx = this._live.txs.find((t) => t.id === id);
    const outcome = tx?.result?.outcome;

    if (!tx || !outcome || !['success', 'error', 'invalid'].includes(outcome))
      return;
    this._announcement =
      outcome === 'success'
        ? `Transition ${tx.id} succeeded: ${tx.to}, ${ms(this._duration(tx))}`
        : `${tx.id < 0 ? 'Target' : `Transition ${tx.id}`} failed: ${tx.to}. ${resultLine(tx)}`;
  }

  #open() {
    this.#pill?.hidePopover();
    this.#panel?.showPopover();
    this.#markPointed();
    void this.updateComplete.then(() =>
      this.renderRoot.querySelector<HTMLElement>('.close')?.focus(),
    );
  }

  #close() {
    this.#panel?.hidePopover();
    this.#markPointed();
    this.#pill?.showPopover();
    this.#pill?.focus();
  }

  // The Map holds one selection at a time, so a state or transition takes the place of a view selected from its path.
  #dropView() {
    if (this._inspect === 'view') this._viewSelected = null;
  }

  _selectTx(id: number | null): void {
    this.#dropView();
    this._selectedTx = id;
    this._inspect = id === null ? 'none' : 'tx';
  }

  // A click toggles; the second click of a double-click keeps the state selected.
  _selectState(name: string, keep = false): void {
    this.#dropView();
    this._selectedState = keep || this._selectedState !== name ? name : null;
    this._focusState = name;
    this._inspect = this._selectedState ? 'state' : 'none';
  }

  // The Go button and a double-click share this rule.
  _canGo(state: StateInfo): boolean {
    return (
      !this.readonly &&
      !this._imported &&
      !state.abstract &&
      // A lazy placeholder's params are its own, not those of the state it loads.
      (state.future || state.params.every((p) => p.optional)) &&
      !!this.router
    );
  }

  _go(state: StateInfo): void {
    if (this._canGo(state))
      void this.router?.stateService.go(bareName(state.name)).catch(() => {});
  }

  // The second press of a double-click would select the word under it; a drag still selects text.
  _keepText(event: MouseEvent): void {
    if (event.detail > 1) event.preventDefault();
  }

  // A double-click selects the state and goes to it when it can be gone to.
  _goState(name: string): void {
    const state = this._model.states.find((s) => s.name === name);

    this._selectState(name, true);

    if (state) this._go(state);
  }

  // Selects a state named in the inspector and moves focus to its row or box.
  _revealState(name: string): void {
    this.#selectState(name);
    this._moveFocus = true;
  }

  // Selects a state and opens what hides it, in the Outline and on the Map.
  #selectState(name: string) {
    const hidden = new Set(ancestorsOf(this._model.states, name));

    this.#dropView();
    this._selectedState = name;
    this._focusState = name;
    this._inspect = 'state';
    this._collapsed = new Set(
      [...this._collapsed].filter((state) => !hidden.has(state)),
    );
    this._mapOpen = new Map(
      [...this._mapOpen].filter(([state]) => !hidden.has(state)),
    );
  }

  _selectView(id: number | null): void {
    const map = this._view === 'map';

    const again =
      id === this._viewSelected && (!map || this._inspect === 'view');

    this._viewSelected = again ? null : id;

    if (id !== null) this._viewFocus = id;

    if (!map) return;

    if (this._inspect !== 'view') this.#pathFrom = this._pathState();

    // On the Map a view is shown in the panel's inspector, in place of a state or transition.
    this._selectedState = null;
    this._selectedTx = null;
    this._inspect = this._viewSelected === null ? 'none' : 'view';
  }

  _pointView(id: number | null): void {
    this.#pointedView = id;
    this.#markPointed();
  }

  // Selects a state named in a view's details: on the Map, else in the Outline.
  _showState(name: string): void {
    if (this._view !== 'map' && this.#offered.includes('outline'))
      this._view = 'outline';
    this._revealState(name);
  }

  // The locator marks the view under the pointer, else the selected one, while views of the live router are drawn.
  #markPointed() {
    const tab = this._view === 'views';
    const beside = this._view === 'map' && this._pathShown();

    const shown =
      (tab || beside) &&
      !this._imported &&
      (this.inline || Boolean(this.#panel?.matches(':popover-open')));

    const chosen = tab || this._inspect === 'view' ? this._viewSelected : null;
    const id = shown ? (this.#pointedView ?? chosen) : null;
    const view = this.#viewOf(id);

    // A new snapshot is a new object, so the mark follows a view that changed or left.
    if (view !== this.#markedView) this.#mark(view);
  }

  #viewOf(id: number | null): ViewInfo | null {
    return this._model.views?.views.find((view) => view.id === id) ?? null;
  }

  #mark(view: ViewInfo | null) {
    this.#markedView = view;
    this.viewLocator?.highlight(view);
  }

  // A view that left the snapshot is no longer selected or pointed at.
  #forgetGoneViews() {
    if (this.#viewOf(this._viewSelected) === null) {
      this._viewSelected = null;

      if (this._inspect === 'view') this._inspect = 'none';
    }

    if (this.#viewOf(this.#pointedView) === null) this.#pointedView = null;
  }

  // A view is inspected on the Map only from its path; once the path goes, so do the inspection and the page's outline.
  #dropStrandedView() {
    if (this._inspect !== 'view') return;

    if (this._view === 'map' && this._pathShown()) return;

    // The Views tab keeps its selection for its own details.
    if (this._view !== 'views') this._viewSelected = null;
    this._inspect = 'none';
  }

  // The states tied to the view selected on the Map, and how: the one whose content created it, and the one that fills it.
  _linkedStates(): ReadonlyMap<string, string> {
    const view = this._inspect === 'view' && this.#viewOf(this._viewSelected);

    if (!view) return new Map();

    const ties: [string, string][] = [
      [view.context, 'created the selected view'],
      [view.fill?.state ?? '', 'fills the selected view'],
    ];

    return new Map(ties.filter(([name]) => name));
  }

  _clearSelection(): void {
    this.#dropView();
    this._selectedState = null;
    this._selectedTx = null;
    this._inspect = 'none';
  }

  // Clears the selection; focus inside the inspector, which then hides, goes back to where the selection was made.
  _dismiss(): void {
    const from = this.#selectionSources();

    const held = this.shadowRoot?.activeElement?.closest(
      '.inspector-pane, .router-pane',
    );

    this._clearSelection();

    if (!held) return;

    void this.updateComplete.then(() =>
      from
        .find((element) => element?.isConnected && element.checkVisibility())
        ?.focus(),
    );
  }

  // Where the current selection was made, most specific first, then the Map or Outline's tab stop.
  #selectionSources(): (HTMLElement | null)[] {
    const find = (selector: string) =>
      this.renderRoot.querySelector<HTMLElement>(selector);

    const tx = this._inspect === 'tx';

    return [
      this._inspect === 'router' ? find('.brand') : null,
      tx ? find('.ticks') : null,
      tx ? find('.log .tx.selected > .line') : null,
      this._inspect === 'state' ? find('.map-node.selected') : null,
      this._inspect === 'view' ? find('.vp-chip[aria-pressed="true"]') : null,
      find('[role="treeitem"][tabindex="0"]'),
      find('.map-node'),
      // The narrowest panel shows only its tabs.
      find('.tabs [aria-selected="true"]'),
    ];
  }

  // Escape anywhere in the panel clears a selection, once whatever had focus has passed it up.
  #onKey(event: KeyboardEvent) {
    // SAFETY: the listener is on the panel, whose event targets are its own elements
    const target = event.target as Element;

    if (
      event.key !== 'Escape' ||
      event.defaultPrevented ||
      this._inspect === 'none' ||
      target.closest(
        'input:not([type="range"]), textarea, select, [contenteditable]',
      )
    )
      return;

    event.preventDefault();
    this._dismiss();
  }

  // A click on the Map's empty room clears the selection; one on anything drawn, or that ends a drag, does not.
  #onMapClick(event: MouseEvent) {
    const press = this.#press;
    // SAFETY: the listener is on the Map viewport, whose event targets are its own elements
    const target = event.target as Element;

    this.#press = undefined;

    if (
      this._inspect === 'none' ||
      !target.matches('.map-scroll, .nested, .map') ||
      (press &&
        Math.hypot(event.clientX - press.x, event.clientY - press.y) >= DRAG)
    )
      return;

    this._dismiss();
  }

  // The state the inspector popover sits beside: the selected state, or a selected transition's target.
  get _anchorState(): string | null {
    if (this._inspect === 'state') return this._selectedState;

    return this._inspect === 'tx'
      ? (this._tx(this._selectedTx)?.to ?? null)
      : null;
  }

  // Whether the dock has room for the inspector popover beside the diagram. It follows the diagram's size, never the selection.
  _beside(nested: NestedLayout): boolean {
    return !this._maxed && this._mapSize.width - nested.placed.width >= ASIDE;
  }

  // The room kept at the diagram's end so the popover's column is empty before anything is selected, and nothing moves when it is.
  _reserve(nested: NestedLayout): number {
    if (!this._beside(nested)) return 0;

    const spare = this._mapSize.width - nested.placed.width;

    // Centred while a column is free either side; past that the diagram gives up its end margin first.
    return Math.max(0, Math.min(ASIDE, ASIDE * 2 - spare));
  }

  // The room the Map is shown in, for the view of a layout.
  _room(nested: NestedLayout): Room {
    return {
      ...this._mapSize,
      reserve: this._reserve(nested),
      // A dock without the column has the popover over the diagram, which can then be pulled out from under it.
      slack: this._maxed || this._beside(nested) ? 0 : ASIDE,
      foot: this._map?.MINI_FOOT ?? 0,
      rtl: nested.rtl,
    };
  }

  // Where the diagram sits: where it was panned to, else fitted, and when it overflows with the current state in the middle.
  _viewOf(nested: NestedLayout): View {
    const map = this._map;
    const room = this._room(nested);
    const size = nested.placed;

    if (!map) return { x: 0, y: 0 };

    if (this._mapPan) return map.clampView(this._mapPan, size, room);

    const current = nested.rects.get(this._model.current.name);

    return current && map.overflows(size, room)
      ? map.centreView(current, size, room)
      : map.fitView(size, room);
  }

  _pans(nested: NestedLayout): boolean {
    return Boolean(this._map?.overflows(nested.placed, this._mapSize));
  }

  // Moves the view and says whether it moved; a drag or the wheel moves it at once, anything else eases.
  _panTo(nested: NestedLayout, view: View, eased: boolean): boolean {
    const now = this._viewOf(nested);

    const next =
      this._map?.clampView(view, nested.placed, this._room(nested)) ?? now;

    if (next.x === now.x && next.y === now.y) return false;

    this.#direct = !eased;
    this._mapPan = next;

    return true;
  }

  _reveal(nested: NestedLayout, name: string): void {
    const rect = nested.rects.get(name);

    if (!rect || !this._map) return;

    const view = this._map.revealView(
      this._viewOf(nested),
      rect,
      nested.placed,
      this._room(nested),
    );

    this._panTo(nested, view, true);
  }

  _zoomBy(nested: NestedLayout, steps: number): void {
    const last = (this._map?.ZOOMS.length ?? 1) - 1;
    const step = Math.min(last, Math.max(0, nested.step + steps));

    if (step !== nested.step) this._mapZoom = step;
  }

  _fit(): void {
    this._mapPan = null;
    this._mapZoom = null;
  }

  _depthClass(name: string): string {
    return depthClass(ancestorsOf(this._model.states, name).length + 1);
  }

  // What colour says: a state's identity, except while a transition is in focus, when it says what that transition does.
  get #mode(): 'tx' | 'state' | 'rest' {
    if (this._focusTx) return 'tx';

    return this._inspect === 'state' ? 'state' : 'rest';
  }

  // The nested layout, when it is loaded, chosen and offered at this width.
  _nested(): NestedLayout | null {
    if (
      !this._map ||
      this._view !== 'map' ||
      this._layoutPref !== 'nested' ||
      this._mapSize.width < NESTED_MIN_WIDTH
    )
      return null;

    return this._map.layoutNested(this);
  }

  // Whether the view path is drawn under the Map: wanted, loaded, and for a session that holds views.
  _pathShown(): boolean {
    return (
      this._view === 'map' &&
      this._mapViews &&
      !this._hides('path') &&
      Boolean(this._viewMap) &&
      this.#holdsViews()
    );
  }

  // The state whose view path is drawn: the selected state, the one a selected view was picked from, else the active one.
  _pathState(): string {
    if (this._inspect === 'state' && this._selectedState !== null)
      return this._selectedState;

    if (this._inspect === 'view' && this.#pathFrom !== null)
      return this.#pathFrom;

    return this._model.current.name;
  }

  #chooseLayout(layout: MapLayout) {
    this._layoutPref = layout;

    if (this.#persists) storeLayout(layout);
  }

  #chooseViews(shown: boolean) {
    this._mapViews = shown;

    if (this.#persists) storeViews(shown);
  }

  // Session export and import

  session(redaction?: Partial<Redaction>): Session | undefined {
    const shown = this._imported;

    // A paused panel still records, so its session is the whole recording; a replay's ends at the playhead.
    const session =
      !shown || shown.kind === 'paused'
        ? this.#liveSession()
        : shown.kind === 'replay'
          ? shown.session
          : shown.source;

    return (
      session &&
      redactSession(session, redactionOf({ ...this.redaction, ...redaction }))
    );
  }

  // The recorder's session, with the spans that ran during its transitions when the panel was given any.
  #liveSession(): Session | undefined {
    const session = this.#recorder?.session({ params: 'all' });

    if (!session || !this.#spans.size) return session;

    const spans = spansDuring(
      this.spans,
      fold(session.events).txs,
      session.timeOrigin,
      session.t,
    );

    return spans.length ? { ...session, spans } : session;
  }

  importSession(session: Session): void {
    checkVersion(session);
    this.stop();
    this.#replay = undefined;
    this.#hold('imported', session, fold(session.events));
    this.#resetSelection();
    this._announcement = `Imported session ${session.routerId}, ${this._model.txs.length} transitions. Live updates paused.`;
  }

  // Shows `source` at its last transition.
  #hold(
    kind: Shown['kind'],
    source: Session,
    model: Model,
    txs: readonly Tx[] = model.txs,
  ) {
    this._imported = {
      kind,
      source,
      txs,
      stop: txs.length - 1,
      // The recorder drops its oldest transitions, so those without a stop come first.
      older: model.txs.slice(0, model.txs.length - txs.length),
      session: source,
      model,
    };
  }

  /**
   * Replays `session` on its own clock, as it was recorded, in place of the live router; the promise settles at its
   * end, or when `stop()` is called. The router's states and views show from the start.
   */
  play(
    session: Session,
    { speed = 1, loop = false }: PlayOptions = {},
  ): Promise<void> {
    checkVersion(session);

    if (!(Number.isFinite(speed) && speed > 0))
      throw new RangeError(`speed must be finite and above 0, not ${speed}`);

    this.stop();
    this.#resetSelection();
    this.#pending = this.#chosen ?? undefined;
    this._notice = null;
    this._announcement = `Replaying session ${session.routerId}.`;
    this.#hold('replay', session, fold(session.events));

    const span = replaySpan(session);

    return new Promise((done) => {
      this.#replay = { ...span, speed, loop, at: span.start, began: 0, done };
      this.#run(this.#replay);
    });
  }

  // Runs a replay's clock from its playhead.
  #run(replay: Replay) {
    replay.began =
      performance.now() - (replay.at - replay.start) / replay.speed;
    this.#frame(replay);
  }

  #frame(replay: Replay) {
    // SAFETY: a replay's clock runs only while the panel shows it
    const shown = this._imported!;
    const { start, end, speed, loop, began, folded } = replay;
    const at = Math.min(end, start + (performance.now() - began) * speed);
    const session = sessionAt(shown.source, at);
    const count = session.events.length;

    // A frame that adds no event moves the clock alone, so running transitions tick without a new fold.
    const model = folded?.count === count ? folded.model : fold(session.events);

    replay.at = at;
    replay.folded = { count, model };
    this._imported = { ...shown, session, model, stop: model.txs.length - 1 };

    if (at < end) replay.timer = setTimeout(() => this.#frame(replay), FRAME);
    else if (loop)
      replay.timer = setTimeout(() => {
        replay.at = start;
        this.#run(replay);
      }, LOOP_PAUSE);
    else {
      replay.timer = undefined;
      replay.done();
    }
  }

  // Stops a replay's clock and says whether it ran.
  #halt(): boolean {
    const replay = this.#replay;

    if (!replay?.timer) return false;
    clearTimeout(replay.timer);
    replay.timer = undefined;
    this.requestUpdate();

    return true;
  }

  /** Stops a replay where it is, and settles the promise `play()` returned. */
  stop(): void {
    this.#halt();
    this.#replay?.done();
  }

  /** Whether the panel is held: it follows neither the router nor a replay's clock. */
  get paused(): boolean {
    return Boolean(this._imported) && !this.#replay?.timer;
  }

  /** Holds a live panel at its newest transition, or a replay at its playhead. */
  pause(): void {
    this.#flush();

    if (this.paused) return;

    if (this.#halt()) {
      this._announcement = `Replay paused. ${this._stopText()}`;

      return;
    }

    const recorder = this.#recorder;
    const session = this.#liveSession();

    if (!recorder || !session) return;

    const history = historyOf(recorder);

    // The snapshots the recorder kept include the latest of each, which are the ones the session holds.
    const events = history.length
      ? [
          ...session.events.filter(
            ({ type }) => type !== 'states' && type !== 'views',
          ),
          ...history,
        ]
      : session.events;

    this.#hold('paused', { ...session, events }, this._live, this.#stops());
    this.#fresh = 0;
    this._notice = null;
    this._announcement = `Paused. ${this._stopText()} Recording continues.`;
  }

  // A router or recorder set just before a call attaches in the update that is still to come.
  #flush() {
    if (this.isConnected) this.performUpdate();
  }

  // The transitions of the log whose events the recorder still holds, the only ones a stop can be rebuilt from.
  #stops(): Tx[] {
    const held = new Set(this.#recorder?.events.map(startedBy));

    return this._live.txs.filter(({ id }) => held.has(id));
  }

  /** Goes back to the live router, or on with a replay: from its start when it had reached its end. */
  resume(): void {
    if (!this.paused) return;

    const replay = this.#replay;

    // The row goes with the pause, so focus in it moves to the button that stays.
    if (this.shadowRoot?.activeElement?.closest('.seek'))
      void this.updateComplete.then(() =>
        this.renderRoot.querySelector<HTMLElement>('.pause')?.focus(),
      );

    if (replay) {
      if (replay.at >= replay.end) {
        replay.at = replay.start;
        this.#pending = this.#chosen ?? undefined;
      }

      this.#run(replay);
      this.#dropGoneTx();
      this._announcement = 'Replay resumed.';
    } else if (this._imported?.kind === 'paused') {
      const fresh = this._fresh;

      this._imported = null;
      this._notice = null;
      this.#dropGoneTx();
      this._announcement = `Showing the live router.${fresh ? ` ${fresh} new ${fresh === 1 ? 'transition' : 'transitions'}.` : ''}`;
    }
  }

  /** Shows the router as transition `tx` left it, pausing first. */
  seek(tx: number): void {
    this.#flush();

    const stop = (this._imported?.txs ?? this.#stops()).findIndex(
      ({ id }) => id === tx,
    );

    if (stop < 0) throw new RangeError(`no transition ${tx} to show`);

    this.pause();
    this._seekTo(stop);
    this._announcement = this._stopText();
  }

  _seekTo(stop: number): void {
    // SAFETY: only `seek()` and the row call this, and both hold the panel first
    const shown = this._imported!;
    const session = stopAt(shown.source, shown.txs, stop);
    const model = fold(session.events);

    // The source can hold older transitions than the log does.
    const txs = [...shown.older, ...model.txs.slice(-stop - 1)];

    this._imported = { ...shown, stop, session, model: { ...model, txs } };
    this.#dropGoneTx();

    if (this.#replay) this.#replay.at = Math.min(this.#replay.end, session.t);
  }

  // A selected transition the model does not hold, one after the stop or dropped while paused, is no longer selected.
  #dropGoneTx() {
    if (this._selectedTx === null || this._tx(this._selectedTx)) return;

    this._selectedTx = null;

    if (this._inspect === 'tx') this._inspect = 'none';
  }

  /** The transition a held panel is shown at. */
  get _stopTx(): Tx | undefined {
    return this.paused && this._imported?.txs.length
      ? this._model.txs.at(-1)
      : undefined;
  }

  _stopText(): string {
    const shown = this._imported;
    const tx = this._stopTx;

    if (!shown || !tx) return 'No transitions to step through.';

    const what =
      tx.id < 0
        ? 'Invalid target'
        : `Transition ${tx.id} ${statusLabel[tx.result?.outcome ?? 'running']}`;

    return `${what}: ${tx.to}, ${shown.stop + 1} of ${shown.txs.length}.`;
  }

  /** How many transitions the recorder has added since the panel was paused. */
  get _fresh(): number {
    return this._imported?.kind === 'paused' ? this.#fresh : 0;
  }

  _heldWithControls(): boolean {
    return this.paused && !this._hides('controls');
  }

  // What the session holds beyond the folded model: its event count and what it lost.
  _sessionFacts(): SessionFacts {
    const imported = this._imported?.session;

    if (imported)
      return {
        routerId: imported.routerId,
        events: imported.events.filter((event) => !SNAPSHOTS.has(event.type))
          .length,
        dropped: imported.dropped,
      };

    const recorder = this.#recorder;

    return {
      routerId: recorder?.routerId ?? '',
      events: recorder?.events.length ?? 0,
      dropped: recorder?.dropped ?? 0,
    };
  }

  #goLive() {
    this.stop();
    this.#replay = undefined;
    this._imported = null;
    this._notice = null;
    this.#resetSelection();
    this._announcement = 'Showing the live router.';
  }

  // The toggle decides both ways; off falls back to the configured allowlist, or to none when that is 'all'.
  _exportSession(): Session | undefined {
    const configured = this.redaction.params;

    return this.session({
      params: this._keepValues ? 'all' : configured === 'all' ? [] : configured,
      messages: this._keepMessages,
    });
  }

  #export() {
    const session = this._exportSession();

    if (!session) return;

    const blob = new Blob([JSON.stringify(session, null, 1)], {
      type: 'application/json',
    });

    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `ui-router-session-${session.routerId}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href));
  }

  #fail(text: string) {
    this._notice = { text, fault: true };
    this._announcement = text;
  }

  async #readFile(file: File | undefined) {
    if (!file) return;
    this._notice = null;

    let json: unknown;

    try {
      json = JSON.parse(await file.text());
    } catch {
      this.#fail(`Import failed: ${file.name} is not JSON.`);

      return;
    }

    let reader: SessionReader;

    try {
      reader = await this._importReader();
    } catch {
      this.#fail('Import failed: the session reader did not load. Try again.');

      return;
    }

    const read = reader.readSession(json);

    if (!read.ok) {
      this.#fail(`Import failed: ${read.error}`);

      return;
    }

    this.importSession(read.session);

    const skipped = [
      ...(read.skipped
        ? [
            `${read.skipped} ${read.skipped === 1 ? 'event' : 'events'} of a kind this version does not read`,
          ]
        : []),
      ...(read.skippedSpans
        ? [
            `${read.skippedSpans} ${read.skippedSpans === 1 ? 'span' : 'spans'} that did not read`,
          ]
        : []),
    ];

    if (skipped.length)
      this._notice = { text: `${skipped.join(' and ')} skipped`, fault: false };
  }

  #onDrop(event: DragEvent) {
    event.preventDefault();
    void this.#readFile(event.dataTransfer?.files[0]);
  }

  // Derived model

  get _runningTx(): Tx | undefined {
    return this._model.txs.findLast((tx) => !tx.result);
  }

  get _focusTx(): Tx | undefined {
    return (
      this._tx(this._previewTx) ?? this._tx(this._selectedTx) ?? this._runningTx
    );
  }

  #erroredState(tx: Tx): string | null {
    if (tx.result?.outcome !== 'error') return null;

    return tx.resolves.find((r) => !r.ok)?.state ?? tx.to;
  }

  _role(state: StateInfo): Role {
    const tx = this._focusTx;

    if (tx) {
      if (this.#erroredState(tx) === state.name) return 'errored';

      if (tx.entering.includes(state.name)) return 'entering';

      if (tx.exiting.includes(state.name)) return 'exiting';

      if (tx.retained.includes(state.name)) return 'retained';
    }

    const { states, current } = this._model;

    if (state.name === current.name) return 'current';

    if (ancestorsOf(states, current.name).includes(state.name))
      return 'ancestor';

    return state.future ? 'future' : 'inactive';
  }

  _children(): Map<string | null, StateInfo[]> {
    return childrenOf(this._model.states);
  }

  _rows(): Row[] {
    const children = this._children();
    const rows: Row[] = [];

    const walk = (parent: string | null, depth: number) => {
      const kids = children.get(parent) ?? [];
      kids.forEach((state, index) => {
        const hasChildren = (children.get(state.name) ?? []).length > 0;
        rows.push({
          state,
          depth,
          hasChildren,
          setsize: kids.length,
          posinset: index + 1,
        });

        if (hasChildren && !this._collapsed.has(state.name))
          walk(state.name, depth + 1);
      });
    };

    walk(null, 1);

    return rows;
  }

  _paramBase(tx: Tx): Params {
    const first = (this._origin(tx) ?? tx).id;

    return (
      this._model.txs.findLast(
        (t) => t.id >= 0 && t.id < first && t.result?.outcome === 'success',
      )?.toParams ?? tx.fromParams
    );
  }

  // Render

  render(): TemplateResult | typeof nothing {
    if (!this.inline && !hasPopover()) return nothing;

    const inspected =
      this._inspect === 'tx' ? this._tx(this._selectedTx) : undefined;

    const imported = Boolean(this._imported);

    return html`
      ${this.inline ? nothing : this.#renderPill()}
      <div
        class="panel"
        popover=${this.inline ? nothing : 'manual'}
        role="region"
        aria-label=${this._label ?? 'Router devtools'}
        data-tab=${this._tab}
        data-view=${this._view}
        data-inspect=${this._inspect}
        data-mode=${this.#mode}
        ?data-max=${this._maxed}
        ?data-maximised=${this._max}
        ?data-imported=${imported}
        @dragover=${(e: DragEvent) => e.preventDefault()}
        @drop=${this.#onDrop}
        @keydown=${this.#onKey}
      >
        ${this.#renderTitle()}
        ${this._heldWithControls() ? this.#seekRow?.renderSeek(this) : nothing}
        <div class="body">
          <section
            class="pane tree-pane"
            id="pane-tree"
            role="tabpanel"
            aria-labelledby="h-states"
          >
            ${this.#sectionHead('1', HEADINGS[this._view], 'h-states')}
            <div class="pane-switch">${this.#renderSwitch()}</div>
            ${this.#renderStates()}
          </section>
          ${this._view === 'outline' || this._hides('log') ? nothing : renderScrubber(this)}
          ${this._hides('log') ? nothing : this.#renderLogPane()}
          ${this._hides('inspector') ? nothing : this.#renderInspectorPanes(inspected)}
        </div>
      </div>
      <input
        class="file visually-hidden"
        type="file"
        accept=".json,application/json"
        tabindex="-1"
        aria-hidden="true"
        @change=${(e: Event) => {
          // SAFETY: the listener is on this <input>
          const input = e.currentTarget as HTMLInputElement;
          void this.#readFile(input.files?.[0]).then(() => (input.value = ''));
        }}
      />
      <div class="visually-hidden" role="status" aria-live="polite">
        ${this._announcement}
      </div>
    `;
  }

  #renderLogPane() {
    return html`<section
      class="pane log-pane"
      id="pane-log"
      role="tabpanel"
      aria-labelledby="h-log"
    >
      ${this.#sectionHead('2', 'Transitions', 'h-log')}
      <div class="scroll">${renderLog(this)}</div>
    </section>`;
  }

  #renderInspectorPanes(inspected: Tx | undefined) {
    return html`<section class="pane inspector-pane" aria-labelledby="h-insp">
        ${this.#sectionHead('3', 'Inspector', 'h-insp', inspected ? seq(inspected.id) || 'Invalid target' : this.#inspectorAside())}${
          this._inspect === 'none'
            ? nothing
            : html`<button
                class="icon dismiss"
                aria-label="Close inspector"
                title="Close (Esc)"
                @click=${() => this._dismiss()}
              >
                ${closeGlyph}
              </button>`
        }
        <div class="scroll" tabindex="0" role="group" aria-labelledby="h-insp">
          ${this.#renderInspector(inspected)}
        </div>
      </section>
      <section
        class="pane router-pane"
        id="pane-router"
        role="tabpanel"
        aria-labelledby="h-router"
      >
        ${this.#sectionHead('3', 'Router', 'h-router')}
        <div
          class="scroll"
          tabindex="0"
          role="group"
          aria-labelledby="h-router"
        >
          ${renderRouterCard(this, true)}
        </div>
      </section>`;
  }

  #renderStates() {
    if (this._view === 'outline')
      return html`<div class="scroll outline-scroll">
        ${renderOutline(this)}
      </div>`;

    if (this._view === 'timeline')
      return html`<div class="scroll timeline-scroll">
        ${
          this._timeline
            ? this._timeline.renderTimeline(this)
            : this._timelineFailed
              ? html`<p class="empty">${FAILED._timelineFailed}</p>`
              : nothing
        }
      </div>`;

    if (this._view === 'views')
      return html`<div class="scroll views-scroll">
        ${
          this._viewMap
            ? this._viewMap.renderViewMap(this)
            : this._viewsFailed
              ? html`<p class="empty">${FAILED._viewsFailed}</p>`
              : nothing
        }
      </div>`;

    const nested = this._nested();
    const map = this._map;

    /* oxlint-disable lit-a11y/click-events-have-key-events -- Escape anywhere in the panel clears the selection too */
    return html`<div
        class="scroll map-scroll"
        ?data-pan=${nested && this._pans(nested)}
        @pointerdown=${(event: PointerEvent) => {
          this.#press = { x: event.clientX, y: event.clientY };
          map?.startPan(this, event);
        }}
        @click=${this.#onMapClick}
        @wheel=${this.#onWheel}
      >
        ${map ? (nested ? map.renderNested(this, nested) : map.renderMap(this)) : this.#mapNotice()}
      </div>
      ${
        // SAFETY: the path is drawn only once the views' module has loaded
        this._pathShown() ? this._viewMap!.renderPath(this) : nothing
      }`;
    /* oxlint-enable lit-a11y/click-events-have-key-events */
  }

  #mapNotice() {
    return this._mapFailed
      ? html`<p class="empty">${FAILED._mapFailed}</p>`
      : nothing;
  }

  // Outline or Map, and on the Map the nested boxes or the node-link tree; a view offered alone needs no switch.
  #renderSwitch() {
    const offered = this.#offered;

    return html`${
      offered.length > 1
        ? html`<div class="switch" role="group" aria-label="State view">
            ${offered.map(
              (view) =>
                html`<button
                  aria-pressed=${this._view === view}
                  @click=${() => (this._view = view)}
                >
                  ${view}
                </button>`,
            )}
          </div>`
        : nothing
    }${this._view === 'map' && !this._hides('controls') ? this.#renderMapControls() : nothing}`;
  }

  #renderMapControls() {
    const layout = this._nested();
    const nested = Boolean(layout);
    const narrow = this._mapSize.width < NESTED_MIN_WIDTH;
    const why = `Nested boxes need ${NESTED_MIN_WIDTH}px of width`;

    return html`<div class="switch" role="group" aria-label="Map layout">
        <button
          aria-pressed=${nested}
          ?disabled=${narrow}
          title=${narrow ? why : 'Child states inside their parent'}
          @click=${() => this.#chooseLayout('nested')}
        >
          Nested
        </button>
        <button
          aria-pressed=${!nested}
          title="Node-link tree"
          @click=${() => this.#chooseLayout('tree')}
        >
          Tree
        </button>
      </div>
      ${layout ? this.#renderViewTools(layout) : nothing}
      ${this.#holdsViews() && !this._hides('path') ? this.#renderViewsToggle() : nothing}`;
  }

  // Draws the view path under the Map; the viewer's choice is kept, and pressed means wanted, so the press and the click agree while the module loads.
  #renderViewsToggle() {
    const failed = this._mapViews && this._viewsFailed;

    return html`<div class="switch" role="group" aria-label="Under the Map">
      <button
        aria-pressed=${this._mapViews && !failed}
        ?disabled=${failed}
        title=${failed ? FAILED._viewsFailed : this._mapViews ? 'Hide the view path under the Map' : 'Show the view path under the Map'}
        @click=${() => this.#chooseViews(!this._mapViews)}
      >
        View path
      </button>
    </div>`;
  }

  // Whether the session's views snapshot holds any view; an empty one is no snapshot to the path.
  #holdsViews(): boolean {
    return Boolean(this._model.views?.views.length);
  }

  // The view of the Map: its type step, and the way back to the fitted view.
  #renderViewTools(layout: NestedLayout) {
    const last = (this._map?.ZOOMS.length ?? 1) - 1;
    const fitted = this._mapPan === null && this._mapZoom === null;

    return html`<div
      class="switch view-tools"
      role="group"
      aria-label="Map view"
    >
      <button
        class="step"
        aria-label="Zoom out"
        title="Smaller type (−)"
        ?disabled=${layout.step <= 0}
        @click=${() => this._zoomBy(layout, -1)}
      >
        −
      </button>
      <button
        class="step"
        aria-label="Zoom in"
        title="Larger type (+)"
        ?disabled=${layout.step >= last}
        @click=${() => this._zoomBy(layout, 1)}
      >
        +
      </button>
      <button
        title="Fit the map to the panel (0)"
        ?disabled=${fitted}
        @click=${() => this._fit()}
      >
        Fit
      </button>
    </div>`;
  }

  #inspectorAside(): string | undefined {
    if (this._inspect === 'state') return undefined;

    if (this._inspect === 'view') return 'View';

    return this._inspect === 'none' || this._inspect === 'router'
      ? 'Router'
      : undefined;
  }

  #renderInspector(inspected: Tx | undefined) {
    if (inspected) return renderTxInspector(this, inspected);

    if (this._inspect === 'state') return renderStateInspector(this);

    // SAFETY: a view is selected on the Map only from its path, which the views' module draws
    if (this._inspect === 'view')
      return this._viewMap!.renderViewInspector(this);

    return renderRouterCard(this);
  }

  /** A heading's `aria-level`, `depth` below the panel's sections, where `heading-level` moves it from its tag's own. */
  _ariaLevel(depth: 0 | 1): number | typeof nothing {
    const base = Number.isInteger(this.headingLevel)
      ? Math.max(1, this.headingLevel)
      : 2;

    return base === 2 ? nothing : base + depth;
  }

  #sectionHead(n: string, title: string, id: string, aside?: string) {
    return html`<h2 class="section" id=${id} aria-level=${this._ariaLevel(0)}>
      <span class="num">${n}</span
      ><span class="title">${title}</span
      >${aside ? html`<span class="aside">${aside}</span>` : nothing}
    </h2>`;
  }

  #summary() {
    const running = this._runningTx;

    const last = this._model.txs.findLast(
      (tx) => tx.result?.outcome !== 'ignored',
    );

    const status: Status = running
      ? 'running'
      : (last?.result?.outcome ?? 'success');

    const tx = running ?? last;

    const name =
      running?.to ??
      (last && last.result?.outcome !== 'success'
        ? last.to
        : this._model.current.name);

    return {
      status,
      name: name || '(root)',
      took: tx && tx.id >= 0 ? took(this._duration(tx)) : nothing,
    };
  }

  #renderPill() {
    const { status, name, took } = this.#summary();

    return html`<button
      class="pill status-${status}"
      popover="manual"
      @click=${this.#open}
    >
      ${statusGlyph(status)}<span class="visually-hidden"
        >Router ${statusLabel[status]}:</span
      ><span class="pill-name">${elide(name)}</span
      >${took === nothing ? nothing : html`<span class="num">${took}</span>`}${
        this._imported
          ? html`<span class="tag">${SHOWN[this._imported.kind]}</span>`
          : nothing
      }
    </button>`;
  }

  #toggleRouter() {
    this.#dropView();
    this._inspect = this._inspect === 'router' ? 'none' : 'router';
    this._selectedTx = null;
    this._selectedState = null;
  }

  #showTab(tab: 'tree' | 'log' | 'router') {
    if (tab === 'router') {
      this._inspect = 'router';

      return;
    }

    this._tab = tab;

    if (this._inspect === 'router') this._inspect = 'none';
  }

  // The tablist is one tab stop; the arrows wrap, and a tab is selected as it takes focus.
  #onTabKey(event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    // SAFETY: the listener is on the tablist, whose children are its tabs
    const tabs = [
      ...(event.currentTarget as HTMLElement).children,
    ] as HTMLElement[];

    const at = tabs.findIndex((tab) => tab === event.target);

    const to = new Map([
      ['ArrowLeft', at - 1],
      ['ArrowRight', (at + 1) % tabs.length],
      ['Home', 0],
      ['End', -1],
    ]).get(logicalKey(this, event.key));

    if (to === undefined) return;

    const tab = tabs.at(to)!;

    event.preventDefault();
    tab.focus();
    tab.click();
  }

  #renderTabs() {
    const router = this._inspect === 'router';

    const tabs = (
      [
        ['tree', '1', 'States', !router && this._tab === 'tree'],
        ['log', '2', 'Transitions', !router && this._tab === 'log'],
        ['router', '3', 'Router', router],
      ] as const
    ).filter(
      ([tab]) =>
        (tab !== 'log' || !this._hides('log')) &&
        (tab !== 'router' || !this._hides('inspector')),
    );

    if (tabs.length < 2) return nothing;

    return html`<div
      class="tabs"
      role="tablist"
      aria-label="Devtools views"
      @keydown=${this.#onTabKey}
    >
      ${tabs.map(
        ([tab, n, label, selected]) =>
          html`<button
            role="tab"
            aria-selected=${selected}
            aria-controls="pane-${tab}"
            tabindex=${selected ? 0 : -1}
            @click=${() => this.#showTab(tab)}
          >
            <span class="num">${n}</span><span class="label">${label}</span>
          </button>`,
      )}
    </div>`;
  }

  // What Export keeps; each toggle starts from `redaction`.
  _exportToggles(): TemplateResult {
    return html`<div class="switch" role="group" aria-label="Export keeps">
      <button
        aria-pressed=${this._keepValues}
        title=${this._keepValues ? 'Export keeps param values' : 'Export redacts param values; keys stay'}
        @click=${() => (this._keepValues = !this._keepValues)}
      >
        Param values
      </button>
      <button
        aria-pressed=${this._keepMessages}
        title=${this._keepMessages ? 'Export keeps error messages' : 'Export drops error messages'}
        @click=${() => (this._keepMessages = !this._keepMessages)}
      >
        Messages
      </button>
    </div>`;
  }

  // Export and Import belong to the header's controls, and a replay has neither.
  _exports(): boolean {
    return this._imported?.kind !== 'replay' && !this._hides('controls');
  }

  // A replay offers only Live, and only with a live router to return to.
  _sessionShown(): boolean {
    return (
      this._exports() ||
      (this._imported?.kind === 'replay' &&
        Boolean(this.router) &&
        !this._hides('controls'))
    );
  }

  _sessionButtons(): TemplateResult {
    return html`${
      this._imported?.kind === 'replay'
        ? nothing
        : html`<button
            @click=${this.#export}
            aria-label="Export session as JSON"
          >
            Export
          </button>`
    }${
      this._imported && this._imported.kind !== 'paused'
        ? html`<button
            class="live"
            @click=${this.#goLive}
            aria-label="Live: return to the live router"
          >
            Live
          </button>`
        : html`<button
            @click=${() => this.renderRoot.querySelector<HTMLInputElement>('.file')?.click()}
            aria-label="Import session from JSON"
          >
            Import
          </button>`
    }`;
  }

  #renderTitle() {
    const notice = this._notice ?? this.#seekNotice;

    const count = (outcome: string) =>
      this._model.txs.filter((tx) => tx.result?.outcome === outcome).length;

    const counts = [
      ['success', count('success'), 'succeeded'],
      ['error', count('error') + count('invalid'), 'failed'],
      ['redirected', count('redirected'), 'redirected'],
    ] as const;

    const imported = this._imported;

    const summary = this.#summary();

    return html`<div class="titlestrip">
      <span class="summary status-${summary.status}"
        >${statusGlyph(summary.status)}<span class="visually-hidden"
          >Router ${statusLabel[summary.status]}:</span
        ><span class="pill-name">${elide(summary.name)}</span
        >${summary.took === nothing ? nothing : html`<span class="num">${summary.took}</span>`}</span
      >
      ${this._hides('inspector') ? nothing : this.#renderBrand()}
      <div class="strip-switch">${this.#renderSwitch()}</div>
      ${this.#renderTabs()}
      ${imported ? html`<span class="imported tag" title=${imported.session.routerId}>${SHOWN[imported.kind]}</span>` : nothing}
      <span class="spacer"
        >${
          notice
            ? html`<span
                class="notice ${notice.fault ? 'fault' : ''}"
                title=${notice.text}
                >${notice.text}</span
              >`
            : nothing
        }</span
      >
      <span class="counts">
        ${counts.map(
          ([status, n, label]) =>
            html`<span
              class="count status-${status} ${n ? '' : 'zero'}"
              title="${n} ${label}"
              >${statusGlyph(status)}<span class="num">${n}</span
              ><span class="visually-hidden">${label}</span></span
            >`,
        )}
      </span>
      ${this._sessionShown() ? html`<span class="session">${this._sessionButtons()}</span>` : nothing}
      ${this._hides('controls') ? nothing : html`${this.#renderPause()}${this.#renderMax()}`}
      <button
        class="icon close"
        aria-label="Collapse devtools"
        @click=${this.#close}
      >
        ${closeGlyph}
      </button>
    </div>`;
  }

  get #seekNotice(): Notice | undefined {
    return this._seekFailed && this.paused
      ? { text: FAILED._seekFailed, fault: true }
      : undefined;
  }

  #renderBrand() {
    return html`<button
      class="brand ${this._inspect === 'router' || this._inspect === 'tx' ? 'anchor' : ''}"
      aria-pressed=${this._inspect === 'router'}
      title="Router configuration"
      @click=${this.#toggleRouter}
    >
      Router
    </button>`;
  }

  // One button for both, so a press keeps its focus; an imported session has nothing to go on with.
  #renderPause() {
    if (this._imported ? this._imported.kind === 'imported' : !this.router)
      return nothing;

    const label = this.paused ? 'Resume' : 'Pause';

    return html`<button
      class="icon pause ${this._imported?.kind === 'paused' ? 'held' : ''}"
      aria-label=${label}
      title=${label}
      @click=${() => (this.paused ? this.resume() : this.pause())}
    >
      ${this.paused ? resumeGlyph : pauseGlyph}
    </button>`;
  }

  #renderMax() {
    return html`<button
      class="icon max"
      aria-pressed=${this._max}
      aria-label="Maximise devtools"
      title=${this._max ? 'Restore the dock' : 'Maximise'}
      @click=${() => {
        this._max = !this._max;
        this._fit();
      }}
    >
      ${this._max ? minGlyph : maxGlyph}
    </button>`;
  }
}
