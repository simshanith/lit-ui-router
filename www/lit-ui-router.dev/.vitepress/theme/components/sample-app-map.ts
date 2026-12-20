import type { Rect } from 'ui-router-devtools/dist/element/route.js';

// The Sample App Map's simulated router: the sample app's main states and their layout as the devtools' nested Map.

/** The `<ui-view>` a state's view fills: its name (`$default` when unnamed) and the state whose component declares it. */
export interface ViewTarget {
  name: string;
  in: string;
}

export interface MapState {
  url?: string;
  /** What the state's view renders: a custom element tag, or a template function. */
  comp: string;
  view?: ViewTarget;
  resolve?: string;
  /** Leaving with unsaved edits is blocked once by `uiCanExit`. */
  canExit?: boolean;
}

/** The sample app's states by dotted name; `''` is the root. */
export interface StateTable {
  readonly [name: string]: MapState;
}

const IN_APP = { name: '$default', in: '' };

export const STATES: StateTable = {
  '': { comp: '<sample-app>' },
  home: { url: '/home', comp: 'home()', view: IN_APP },
  login: {
    url: '/login',
    comp: '<sample-login>',
    view: IN_APP,
    resolve: 'returnTo',
  },
  mymessages: {
    url: '/mymessages',
    comp: '<sample-my-messages>',
    view: { name: 'mymessages', in: '' },
    resolve: 'folders',
  },
  'mymessages.messagelist': {
    url: '/inbox',
    comp: '<sample-message-list>',
    view: { name: 'messagelist', in: 'mymessages' },
    resolve: 'folder, messages',
  },
  'mymessages.messagelist.message': {
    url: '/5648b50c',
    comp: '<sample-message>',
    view: { name: 'messagecontent', in: 'mymessages' },
    resolve: 'message, nextMessageGetter',
  },
  'mymessages.compose': {
    url: '/compose',
    comp: '<sample-compose>',
    view: { name: 'mymessages', in: '' },
    canExit: true,
  },
  contacts: {
    url: '/contacts',
    comp: '<sample-contacts>',
    view: { name: 'contacts', in: '' },
    resolve: 'contacts',
  },
  'contacts.contact': {
    url: '/fruiz',
    comp: '<sample-contact-view>',
    view: { name: '$default', in: 'contacts' },
    resolve: 'contact',
  },
  'contacts.contact.edit': {
    url: '/edit',
    comp: '<sample-edit-contact>',
    view: { name: '$default', in: 'contacts' },
    canExit: true,
  },
  prefs: { url: '/prefs', comp: '<sample-preferences>', view: IN_APP },
};

/** The top-level states marked `data.requiresAuth`; `login` stands beside their frame. */
export const GUARDED = new Set(['mymessages', 'contacts', 'prefs']);

export const INITIAL_STATE = 'home';

export const parentOf = (name: string): string | null => {
  if (name === '') return null;

  return name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : '';
};

/** The root first, then each state down to `name`. */
export const pathOf = (name: string): string[] => {
  const path: string[] = [];

  for (let at: string | null = name; at !== null; at = parentOf(at))
    path.unshift(at);

  return path;
};

export const childrenOf = (name: string): string[] =>
  Object.keys(STATES).filter(
    (child) => child !== '' && parentOf(child) === name,
  );

export const shortName = (name: string): string => name.split('.').at(-1) ?? '';

export const isGuarded = (name: string): boolean =>
  pathOf(name).some((state) => GUARDED.has(state));

export const urlOf = (name: string): string =>
  pathOf(name)
    .map((state) => STATES[state].url ?? '')
    .join('') || '/';

// Layout: top-level states in one row in declaration order, children stacked inside their parent at its full inner width, the spare room shared out as even gutters.

// Fits the docs column at its narrowest beside the sidebar, so the Map only scales up and scrolls only on a phone.
export const VIEW_WIDTH = 552;

export const HEAD = 24;

const PAD = 8;

const GAP = 8;

const MARGIN = 14;

const CHAR = 6.7;

const MAX_GUTTER = 32;

const GATE_PAD = 8;

const GATE_LABEL = 20;

interface Measured {
  width: number;
  height: number;
  names: string[];
  kids: Measured[];
}

const labelWidth = (name: string) =>
  Math.round(32 + shortName(name).length * CHAR);

function measure(name: string): Measured {
  const names = childrenOf(name);
  const kids = names.map(measure);

  if (!names.length)
    return { width: labelWidth(name), height: HEAD, names, kids };

  return {
    width: Math.max(
      labelWidth(name),
      Math.max(...kids.map((kid) => kid.width)) + 2 * PAD,
    ),
    height:
      HEAD +
      kids.reduce((sum, kid) => sum + kid.height, 0) +
      GAP * (kids.length - 1) +
      PAD,
    names,
    kids,
  };
}

function place(
  rects: Record<string, Rect>,
  name: string,
  x: number,
  y: number,
  width: number,
  measured: Measured,
) {
  rects[name] = { x, y, width, height: measured.height };

  let top = y + HEAD;

  measured.kids.forEach((kid, index) => {
    place(rects, measured.names[index], x + PAD, top, width - 2 * PAD, kid);
    top += kid.height + GAP;
  });
}

function layout() {
  const rects: Record<string, Rect> = {};
  const tops = childrenOf('').map((name) => [name, measure(name)] as const);
  const total = tops.reduce((sum, [, measured]) => sum + measured.width, 0);
  const free = VIEW_WIDTH - 2 * MARGIN - total - 2 * GATE_PAD;
  const gutter = Math.min(MAX_GUTTER, free / (tops.length - 1));
  const extra = (free - gutter * (tops.length - 1)) / tops.length;
  const y = MARGIN + GATE_LABEL + GATE_PAD;
  const tallest = Math.max(...tops.map(([, measured]) => measured.height));
  let x = MARGIN;
  let gateStart: number | undefined;
  let gateEnd = 0;

  for (const [name, measured] of tops) {
    if (GUARDED.has(name) && gateStart === undefined) {
      gateStart = x;
      x += GATE_PAD;
    }

    place(rects, name, x, y, measured.width + extra, measured);
    x += measured.width + extra;

    if (GUARDED.has(name)) gateEnd = x + GATE_PAD;
    x += gutter;
  }

  const gate: Rect = {
    x: gateStart ?? MARGIN,
    y: MARGIN,
    width: gateEnd - (gateStart ?? MARGIN),
    height: GATE_LABEL + GATE_PAD + tallest + GATE_PAD,
  };

  return { rects, gate, height: gate.y + gate.height + MARGIN };
}

const LAYOUT = layout();

export const RECTS = LAYOUT.rects;

export const GATE = LAYOUT.gate;

export const VIEW_HEIGHT = LAYOUT.height;

/** The drawn states in paint order: a parent before its children. */
export const BOXES = Object.keys(STATES)
  .filter((name) => name !== '')
  .map((name) => ({
    name,
    rect: RECTS[name],
    depth: Math.min(3, name.split('.').length),
  }));

/** A state's view in the views panel; `phase` drives its enter and leave transitions. */
export interface LiveView {
  key: number;
  name: string;
  phase: 'enter' | 'in' | 'leave';
}

const addressOf = (name: string) => {
  const view = STATES[name].view;

  return view ? `${view.name}@${view.in}` : '';
};

/** The views drawn: a state deeper on the path that targets the same `<ui-view>` replaces the shallower one's. */
export const drawnViews = <View extends { name: string }>(
  views: readonly View[],
): View[] =>
  views.filter(
    (view, index) =>
      !views
        .slice(index + 1)
        .some((deeper) => addressOf(deeper.name) === addressOf(view.name)),
  );
