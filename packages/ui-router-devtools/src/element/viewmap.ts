// The Views' code, loaded on first use of the Views view so a panel that never shows it does not pay for it.
import { html, nothing, type TemplateResult } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import type { DevtoolsPanel } from './panel.ts';
import type { ViewFill, ViewInfo } from '../schema.ts';
import { ancestorsOf } from '../fold.ts';
import { truncateMiddle } from '../notation.ts';
import { targetText, viewPath, viewTree, type ViewNode } from '../views.ts';
import { roleGlyph } from './glyphs.ts';
import { textWidth } from './measure.ts';
import {
  drawnIn,
  METRICS,
  pack,
  type Box,
  type Drawn,
  type Metrics,
  type Placed,
  type Size,
} from './pack.ts';
import { fitView, type View } from './viewport.ts';
import { inlineStyle } from './inline-style.ts';

export { viewMapStyles } from './viewmap-styles.ts';

/** The Map's dock step, with room for a view's name and the state that fills it in one header. */
const VIEW_METRICS: Metrics = { ...METRICS, max: 320 };

const LONG = 28;

/** The width of the glyph before the state that fills a view. */
const GLYPH = 12;

export interface ViewRow {
  node: ViewNode;
  setsize: number;
  posinset: number;
}

/** Views in tree order, for the arrow keys and the item numbering. */
export const viewRows = (nodes: readonly ViewNode[]): ViewRow[] =>
  nodes.flatMap((node, index) => [
    { node, setsize: nodes.length, posinset: index + 1 },
    ...viewRows(node.children),
  ]);

// A name that repeats in the tree, `$default` above all, is told apart by its path.
const repeatedNames = (views: readonly ViewInfo[]): Set<string> => {
  const seen = new Set<string>();
  const repeated = new Set<string>();

  for (const { name } of views) (seen.has(name) ? repeated : seen).add(name);

  return repeated;
};

interface Scene {
  host: DevtoolsPanel;
  repeated: ReadonlySet<string>;
  /** The states on the active path, and the root. */
  active: ReadonlySet<string>;
  focus: number | undefined;
  rows: ReadonlyMap<number, ViewRow>;
  /** The view drawn as selected. */
  selected: number | null;
}

const viewName = (view: ViewInfo, scene: Pick<Scene, 'repeated'>): string =>
  scene.repeated.has(view.name) ? view.fqn : view.name;

const stateText = (state: string): string =>
  state ? truncateMiddle(state, LONG) : '(root)';

// A sticky state stays filling its views after it is left; such a fill is not on the active path.
const inactive = (fill: ViewFill | null, scene: Pick<Scene, 'active'>) =>
  Boolean(fill && !scene.active.has(fill.state));

/** A view's item as it reads on screen: its name, the state that fills it or Empty, and Inactive off the active path. */
export const viewLabel = (
  view: ViewInfo,
  scene: Pick<Scene, 'repeated' | 'active'>,
): string =>
  [
    viewName(view, scene),
    view.fill ? stateText(view.fill.state) : 'Empty',
    ...(inactive(view.fill, scene) ? ['Inactive'] : []),
  ].join(' ');

/** What a view's item shows only by its place and colour: that it is a view, and the full name of the state that fills it. */
export const describeView = (
  view: ViewInfo,
  scene: Pick<Scene, 'active'>,
): string => {
  if (!view.fill) return 'view, empty';

  return `view, filled by ${view.fill.state || 'the root'}${inactive(view.fill, scene) ? ', inactive' : ''}`;
};

interface Fonts {
  /** The face names are set in. */
  mono: string;
  /** The face the panel's own tags are set in. */
  sans: string;
}

// A tag is set in uppercase caption type tracked 0.08em.
const tagWidth = (text: string, { sans }: Fonts): number =>
  textWidth(text.toUpperCase(), `400 11px ${sans}`) + text.length * 0.88;

const labelWidth = (
  view: ViewInfo,
  scene: Pick<Scene, 'repeated' | 'active'>,
  fonts: Fonts,
): number => {
  const font = `400 ${VIEW_METRICS.type}px ${fonts.mono}`;

  const parts = [
    textWidth(viewName(view, scene), font),
    ...(view.fill
      ? [GLYPH, textWidth(stateText(view.fill.state), font)]
      : [tagWidth('Empty', fonts)]),
    ...(inactive(view.fill, scene) ? [tagWidth('Inactive', fonts)] : []),
  ];

  // Padding either side, and a gap between each part and the next.
  return Math.ceil(
    16 + 8 * (parts.length - 1) + parts.reduce((a, b) => a + b, 0),
  );
};

const boxOf = (
  node: ViewNode,
  scene: Pick<Scene, 'repeated' | 'active'>,
  fonts: Fonts,
): Box => ({
  name: String(node.view.id),
  label: labelWidth(node.view, scene, fonts),
  children: node.children.map((child) => boxOf(child, scene, fonts)),
});

const MIRRORED: ReadonlyMap<string, string> = new Map([
  ['ArrowLeft', 'ArrowRight'],
  ['ArrowRight', 'ArrowLeft'],
]);

// Up and down move in tree order, right into a view's first nested view and left to the view around it, as in the Outline.
const target = (
  key: string,
  rows: readonly ViewRow[],
  index: number,
): ViewRow | undefined => {
  const row = rows[index];

  switch (key) {
    case 'ArrowDown':
      return rows[index + 1];
    case 'ArrowUp':
      return rows[index - 1];
    case 'Home':
      return rows[0];
    case 'End':
      return rows.at(-1);
    case 'ArrowRight':
      return row?.node.children.length ? rows[index + 1] : undefined;
    default:
      return rows.find((each) => each.node.view.id === row?.node.parent);
  }
};

const MOVES = new Set([
  'ArrowDown',
  'ArrowUp',
  'Home',
  'End',
  'ArrowRight',
  'ArrowLeft',
]);

const onKey = (
  host: DevtoolsPanel,
  event: KeyboardEvent,
  rows: readonly ViewRow[],
  focus: number | undefined,
) => {
  const index = rows.findIndex((row) => row.node.view.id === focus);
  const rtl = getComputedStyle(host).direction === 'rtl';
  const key = (rtl && MIRRORED.get(event.key)) || event.key;

  if (key === 'Enter' || key === ' ') {
    if (focus !== undefined) host._selectView(focus);
  } else if (key === 'Escape' && host._viewSelected !== null)
    host._selectView(null);
  else if (MOVES.has(key)) {
    const next = target(key, rows, index);

    if (next) {
      host._viewFocus = next.node.view.id;
      host._moveFocus = true;
    }
  } else return;

  event.preventDefault();
};

// The glyph the state carries on the Map and in the Outline; a state the snapshot doesn't list takes its role from the active path.
const fillGlyph = (scene: Pick<Scene, 'host' | 'active'>, name: string) => {
  const { host } = scene;
  const state = host._model.states.find((s) => s.name === name);

  if (state) return roleGlyph(host._role(state), state.abstract, false);

  return roleGlyph(
    scene.active.has(name) ? 'ancestor' : 'inactive',
    false,
    false,
  );
};

// The state's name is drawn in ink; its identity colour is the glyph's.
const renderFill = (view: ViewInfo, scene: Pick<Scene, 'host' | 'active'>) => {
  const { fill } = view;

  if (!fill) return html` <span class="tag">Empty</span>`;

  return html` ${fillGlyph(scene, fill.state)}<span
      class="name vm-fill"
      title=${fill.state || '(root)'}
      >${stateText(fill.state)}</span
    >${inactive(fill, scene) ? html` <span class="tag">Inactive</span>` : nothing}`;
};

/* oxlint-disable lit-a11y/click-events-have-key-events, lit-a11y/role-supports-aria-attr -- the tree's keydown handler moves focus and selects for every treeitem; aria-description is a global attribute in ARIA 1.3 */
const renderHead = (scene: Scene, node: ViewNode) => {
  const { host } = scene;
  const { view } = node;
  const row = scene.rows.get(view.id);
  const compound = node.children.length > 0;

  return html`<div
    class="head"
    role="treeitem"
    title=${view.fqn}
    tabindex=${view.id === scene.focus ? 0 : -1}
    aria-label=${viewLabel(view, scene)}
    aria-description=${describeView(view, scene)}
    aria-level=${node.depth}
    aria-setsize=${row?.setsize ?? 1}
    aria-posinset=${row?.posinset ?? 1}
    aria-owns=${compound ? `vm-kids-${view.id}` : nothing}
    aria-expanded=${compound ? 'true' : nothing}
    aria-selected=${scene.selected === view.id}
    @click=${() => host._selectView(view.id)}
    @focus=${() => (host._viewFocus = view.id)}
    @pointerenter=${() => host._pointView(view.id)}
    @pointerleave=${() => host._pointView(null)}
  >
    <span class="name">${viewName(view, scene)}</span>${renderFill(view, scene)}
  </div>`;
};
/* oxlint-enable lit-a11y/click-events-have-key-events, lit-a11y/role-supports-aria-attr */

const boxClasses = (scene: Scene, view: ViewInfo, compound: boolean) =>
  [
    'box',
    compound ? 'open' : 'leaf',
    view.fill ? scene.host._depthClass(view.fill.state) : 'vacant',
    inactive(view.fill, scene) && 'inactive',
    scene.selected === view.id && 'selected',
  ]
    .filter(Boolean)
    .join(' ');

const renderBoxes = (
  scene: Scene,
  placed: Placed,
  nodes: ReadonlyMap<string, ViewNode>,
) =>
  repeat(
    drawnIn(placed, VIEW_METRICS),
    (item) => item.box.name,
    (item) => renderBox(scene, item, nodes),
  );

const renderBox = (
  scene: Scene,
  item: Drawn,
  nodes: ReadonlyMap<string, ViewNode>,
): TemplateResult => {
  const node = nodes.get(item.box.name)!;
  const compound = node.children.length > 0;

  return html`<div
    role="none"
    class=${boxClasses(scene, node.view, compound)}
    data-view=${node.view.id}
    .style=${inlineStyle(`inset-inline-start:${item.x}px;inset-block-start:${item.y}px;inline-size:${item.width}px;block-size:${item.height}px`)}
  >
    ${renderHead(scene, node)}${
      compound
        ? html`<div class="kids" role="group" id="vm-kids-${node.view.id}">
            ${renderBoxes(scene, item.placed, nodes)}
          </div>`
        : nothing
    }
  </div>`;
};

// A state named in the details; it selects that state on the Map from the view path, and in the Outline from the Views.
const stateLink = (host: DevtoolsPanel, name: string) =>
  name
    ? html`<button
        class="link ${host._depthClass(name)}"
        title=${name}
        @click=${() => host._showState(name)}
      >
        ${name}
      </button>`
    : '(root)';

type Fact = readonly [term: string, value: unknown];

export const facts = (host: DevtoolsPanel, view: ViewInfo): Fact[] => {
  const { fill } = view;
  // An imported session's page is not the recorded one, so it has no place to report.
  const place = host._imported ? undefined : host.viewLocator?.describe?.(view);

  return [
    ['Path', view.fqn],
    ['Type', view.type],
    ['Created in', stateLink(host, view.context)],
    ['Filled by', fill ? stateLink(host, fill.state) : 'nothing; empty'],
    ...(fill
      ? ([
          ['Declared', `views.${fill.view}`],
          ['Targets', targetText(fill)],
          ...(fill.component ? [['Component', fill.component] as const] : []),
        ] as const)
      : []),
    ...(place === undefined
      ? []
      : ([['On page', place ?? 'not found']] as const)),
  ];
};

const renderDetail = (host: DevtoolsPanel, view: ViewInfo | undefined) => {
  if (!view) return nothing;

  return html`<section
    class="vm-detail"
    tabindex="0"
    aria-labelledby="h-vm-detail"
  >
    <h3 class="insp-title" id="h-vm-detail" aria-level=${host._ariaLevel(1)}>
      <span class="name">${view.name}</span>
    </h3>
    <dl class="facts">
      ${facts(host, view).map(
        ([term, value]) =>
          html`<dt>${term}</dt>
            <dd>${value}</dd>`,
      )}
    </dl>
  </section>`;
};

// Configs no view took: their content is declared active and is nowhere on the page.
const renderUnmatched = (host: DevtoolsPanel, unmatched: readonly ViewFill[]) =>
  unmatched.length
    ? html`<section class="vm-unmatched" aria-labelledby="h-vm-unmatched">
        <h3
          class="section sub"
          id="h-vm-unmatched"
          aria-level=${host._ariaLevel(1)}
        >
          <span class="title">No view took</span>
        </h3>
        <ul class="plain">
          ${unmatched.map(
            (fill) =>
              html`<li>
                ${stateLink(host, fill.state)}<span class="muted">
                  views.${fill.view} → ${targetText(fill)}</span
                >
              </li>`,
          )}
        </ul>
      </section>`
    : nothing;

const activeStates = (host: DevtoolsPanel): Set<string> => {
  const { states, current } = host._model;

  return new Set(['', current.name, ...ancestorsOf(states, current.name)]);
};

/** The details column, which stands beside the boxes once the Views are this wide; `viewmap-styles.ts` sets both. */
const DETAIL = 296;

const BESIDE = 720;

// Below the drawing in the same room: the configs no view took.
const footOf = (host: DevtoolsPanel): number => feet.get(host) ?? 0;

const feet = new WeakMap<DevtoolsPanel, number>();

/** Measures what sits under the drawing, and draws again once when it changed, so the drawing centres in the room above it. */
export const measureViewMap = (host: DevtoolsPanel): void => {
  const list = host.renderRoot.querySelector<HTMLElement>('.vm-unmatched');

  const foot = list ? Math.ceil(list.getBoundingClientRect().height) : 0;

  if (foot === footOf(host)) return;
  feet.set(host, foot);
  host.requestUpdate();
};

interface Layout {
  placed: Placed;
  view: View;
}

interface Drawing {
  roots: ViewNode[];
  rows: ViewRow[];
  scene: Scene;
  nodes: ReadonlyMap<string, ViewNode>;
}

const drawingOf = (
  host: DevtoolsPanel,
  views: readonly ViewInfo[],
  selected: number | null,
): Drawing => {
  const roots = viewTree(views);
  const rows = viewRows(roots);

  const scene: Scene = {
    host,
    repeated: repeatedNames(views),
    active: activeStates(host),
    focus:
      rows.find((row) => row.node.view.id === host._viewFocus)?.node.view.id ??
      rows[0]?.node.view.id,
    rows: new Map(rows.map((row) => [row.node.view.id, row])),
    selected,
  };

  const nodes = new Map(
    rows.map((row) => [String(row.node.view.id), row.node]),
  );

  return { roots, rows, scene, nodes };
};

const fontsOf = (host: DevtoolsPanel): Fonts => {
  const style = getComputedStyle(host);

  return {
    mono: style.getPropertyValue('--uird-font-mono'),
    sans: style.getPropertyValue('--uird-font'),
  };
};

const packViews = (
  { roots, scene }: Drawing,
  fonts: Fonts,
  room: Size,
): Placed =>
  pack(
    roots.map((root) => boxOf(root, scene, fonts)),
    room,
    VIEW_METRICS,
  );

// Margins are logical, so the view is taken as left to right and mirrors with the page.
const centred = (placed: Placed, room: Size & { reserve: number }): View =>
  fitView(placed, { ...room, slack: 0, foot: 0, rtl: false });

// The Views' container, whose width puts the details beside the boxes; before it is drawn, the room it will hold.
const containerOf = (host: DevtoolsPanel, width: number, margin: number) =>
  host.renderRoot.querySelector('.views-scroll')?.clientWidth ??
  width + margin * 2;

/**
 * Packs the views for the room they are drawn in and places them as the Map's fitted view does: in the middle on an
 * axis they fit, at the start of one they overflow. Where the dock puts the details beside the boxes, the drawing is
 * packed for the room they leave and placed in the whole room as it is before a view is selected, in the middle
 * while their column stays free, else as near it as keeps the column free, so selecting one moves nothing.
 */
const layoutOf = (host: DevtoolsPanel, drawing: Drawing): Layout => {
  const margin = parseFloat(
    getComputedStyle(host).getPropertyValue('--uird-margin'),
  );

  const { width } = host._mapSize;
  const container = containerOf(host, width, margin);
  const beside = container >= BESIDE;
  // Beside the details the room is the container's, which a selection leaves as it was.
  const whole = beside ? container - margin * 2 : width;
  const height = Math.max(0, host._mapSize.height - footOf(host));

  const placed = packViews(drawing, fontsOf(host), {
    width: beside ? whole - DETAIL : width,
    height,
  });

  // As the Map keeps the popover's column: centred while it is free either side, past that the end margin goes first.
  const reserve = beside
    ? Math.max(0, Math.min(DETAIL, DETAIL * 2 - (whole - placed.width)))
    : 0;

  return { placed, view: centred(placed, { width: whole, height, reserve }) };
};

const renderTree = (
  host: DevtoolsPanel,
  { rows, scene, nodes }: Drawing,
  { placed, view }: Layout,
  label: string,
) =>
  html`<div
    class="nested vm-boxes"
    role="tree"
    aria-labelledby=${label}
    .style=${inlineStyle(`inline-size:${placed.width}px;block-size:${placed.height}px;margin-inline-start:${view.x}px;margin-block-start:${view.y}px`)}
    @keydown=${(event: KeyboardEvent) => onKey(host, event, rows, scene.focus)}
  >
    ${
      placed.box
        ? renderBox(
            scene,
            {
              box: placed.box,
              placed,
              x: 0,
              y: 0,
              width: placed.width,
              height: placed.height,
            },
            nodes,
          )
        : renderBoxes(scene, placed, nodes)
    }
  </div>`;

/** The router's `ui-view`s as nested boxes, each named with what fills it, and the selected view's details. */
export const renderViewMap = (host: DevtoolsPanel): TemplateResult => {
  const snapshot = host._model.views;

  if (!snapshot) return html`<p class="empty">This session holds no views.</p>`;

  const drawing = drawingOf(host, snapshot.views, host._viewSelected);

  const selected = snapshot.views.find(
    (view) => view.id === host._viewSelected,
  );

  return html`<div class="viewmap" ?data-detail=${Boolean(selected)}>
    <div class="vm-main">
      ${
        drawing.rows.length
          ? renderTree(host, drawing, layoutOf(host, drawing), 'h-states')
          : html`<p class="empty">No ui-view is registered with the router.</p>`
      }
      ${renderUnmatched(host, snapshot.unmatched)}
    </div>
    ${renderDetail(host, selected)}
  </div>`;
};

// The view path under the Map

const OTHERS = 'others';

const keyOf = (id: number): string => `view-${id}`;

const STEPS: ReadonlyMap<string, number> = new Map([
  ['ArrowLeft', -1],
  ['ArrowUp', -1],
  ['ArrowRight', 1],
  ['ArrowDown', 1],
]);

const flat = (nodes: readonly ViewNode[]): ViewNode[] =>
  nodes.flatMap((node) => [node, ...flat(node.children)]);

interface PathScene extends Pick<Scene, 'host' | 'repeated' | 'active'> {
  /** The item that takes Tab. */
  focus: string | undefined;
}

// The path is one tab stop; the arrow keys step through its items in order, Home and End to either end.
const onPathKey = (host: DevtoolsPanel, event: KeyboardEvent) => {
  const items = [
    ...host.renderRoot.querySelectorAll<HTMLElement>('.vp button'),
  ];

  const at = items.findIndex((item) => item === event.target);
  const rtl = getComputedStyle(host).direction === 'rtl';
  const key = (rtl && MIRRORED.get(event.key)) || event.key;
  const step = STEPS.get(key);

  const next =
    key === 'Home'
      ? items[0]
      : key === 'End'
        ? items.at(-1)
        : step === undefined
          ? undefined
          : items[at + step];

  if (!next) return;

  event.preventDefault();
  next.focus();
};

const separator = (glyph: string) =>
  html`<span class="vp-sep" aria-hidden="true">${glyph}</span>`;

const renderItem = (
  scene: PathScene,
  node: ViewNode,
  index: number,
): TemplateResult => {
  const { host } = scene;
  const { view } = node;
  const key = keyOf(view.id);

  // In the row a nested view follows the view that holds it, and a sibling follows the one before it.
  const sep = index
    ? separator('+')
    : node.depth > 1
      ? separator('›')
      : nothing;

  return html`<div
    class="vp-item ${view.fill ? host._depthClass(view.fill.state) : 'vacant'}"
  >
    ${sep}<button
      class="vp-chip"
      tabindex=${key === scene.focus ? 0 : -1}
      aria-pressed=${host._inspect === 'view' && host._viewSelected === view.id}
      aria-label=${viewLabel(view, scene)}
      aria-description=${describeView(view, scene)}
      title=${view.fqn}
      @click=${() => host._selectView(view.id)}
      @focus=${() => (host._pathFocus = key)}
      @pointerenter=${() => host._pointView(view.id)}
      @pointerleave=${() => host._pointView(null)}
    >
      <span class="name">${viewName(view, scene)}</span
      >${renderFill(view, scene)}
    </button>
    ${
      node.children.length
        ? html`<div class="vp-inner">
            ${node.children.map((child, at) => renderItem(scene, child, at))}
          </div>`
        : nothing
    }
  </div>`;
};

const renderOthers = (host: DevtoolsPanel, others: number, focus?: string) =>
  others
    ? html`<button
        class="vp-more"
        tabindex=${focus === OTHERS ? 0 : -1}
        title="Every view, in the Views tab"
        @click=${() => (host._view = 'views')}
        @focus=${() => (host._pathFocus = OTHERS)}
      >
        +${others} other ${others === 1 ? 'view' : 'views'}
      </button>`
    : nothing;

/**
 * The view path under the Map: the views the selected state fills, else the active state's, inside the views that
 * hold them, as one row of items in the dock and as nested boxes in the sheet. A state on the active path that fills
 * no view shows the path of the nearest ancestor that does.
 */
export const renderPath = (host: DevtoolsPanel): TemplateResult => {
  // SAFETY: the panel draws the path only for a snapshot that holds views
  const { views } = host._model.views!;
  const state = host._pathState();
  const active = activeStates(host);

  const path = viewPath(
    views,
    state,
    active.has(state) ? ancestorsOf(host._model.states, state) : [],
  );

  if (!path)
    return html`<div
      class="vp"
      role="group"
      aria-label="Views of ${state || 'the root'}"
    >
      <span class="vp-caption">Views</span>
      <span class="vp-none">${stateText(state)} fills no view now</span>
    </div>`;

  const items = flat(path.nodes);
  // SAFETY: a path is found only for a state that fills one of its views
  const own = items.find((node) => node.view.fill?.state === path.state)!;

  const keys = [
    ...items.map((node) => keyOf(node.view.id)),
    ...(path.others ? [OTHERS] : []),
  ];

  const selected =
    host._inspect === 'view' && host._viewSelected !== null
      ? keyOf(host._viewSelected)
      : undefined;

  const focus =
    [host._pathFocus, selected].find((key): key is string =>
      Boolean(key && keys.includes(key)),
    ) ?? keyOf(own.view.id);

  const scene = { host, repeated: repeatedNames(views), active, focus };

  return html`<div
    class="vp"
    role="toolbar"
    aria-label="Views of ${path.state || 'the root'}"
    aria-orientation=${host._tier === 'dock' || host._tier === 'full' ? 'horizontal' : 'vertical'}
    @keydown=${(event: KeyboardEvent) => onPathKey(host, event)}
  >
    <span class="vp-caption" aria-hidden="true"
      >Views${
        path.state === state
          ? nothing
          : html` <span class="vp-of">of ${stateText(path.state)}</span>`
      }</span
    >
    ${path.nodes.map((node, index) => renderItem(scene, node, index))}
    ${renderOthers(host, path.others, focus)}
  </div>`;
};

/** The view selected from the Map's view path, in the panel's own inspector. */
export const renderViewInspector = (host: DevtoolsPanel): TemplateResult => {
  // SAFETY: the panel drops a view selection when its view leaves the snapshot
  const { views } = host._model.views!;
  const view = views.find((each) => each.id === host._viewSelected)!;

  return html`<div class="inspector vm-inspector">
    <p class="insp-title">
      <span class="name"
        >${viewName(view, { repeated: repeatedNames(views) })}</span
      >
    </p>
    <dl class="facts">
      ${facts(host, view).map(
        ([term, value]) =>
          html`<dt>${term}</dt>
            <dd>${value}</dd>`,
      )}
    </dl>
  </div>`;
};
