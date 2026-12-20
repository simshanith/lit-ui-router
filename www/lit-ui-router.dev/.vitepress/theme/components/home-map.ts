import { reactive } from 'vue';
import type { Rect } from 'ui-router-devtools/dist/element/route.js';

// The home Map's simulated router: the sample app's states, their layout as the devtools' nested Map, and the signal the hero glints read.

export interface MapState {
  url?: string;
  comp: string;
  resolve?: string;
  /** Leaving with a dirty draft is blocked once by `uiCanExit`. */
  canExit?: boolean;
}

/** The sample app's states by dotted name; `''` is the root. */
export interface StateTable {
  readonly [name: string]: MapState;
}

export const STATES: StateTable = {
  '': { comp: 'app-root' },
  home: { url: '/home', comp: 'app-home' },
  login: { url: '/login', comp: 'login-form' },
  mymessages: { url: '/mymessages', comp: 'my-messages', resolve: 'folders' },
  'mymessages.messagelist': {
    url: '/inbox',
    comp: 'message-list',
    resolve: 'messages',
  },
  'mymessages.messagelist.message': {
    url: '/5648b50c',
    comp: 'message-view',
    resolve: 'message',
  },
  'mymessages.compose': {
    url: '/compose',
    comp: 'compose-message',
    canExit: true,
  },
  contacts: { url: '/contacts', comp: 'contact-list', resolve: 'contacts' },
  'contacts.contact': {
    url: '/hpiggy',
    comp: 'contact-view',
    resolve: 'contact',
  },
  'contacts.contact.edit': {
    url: '/edit',
    comp: 'edit-contact',
    canExit: true,
  },
  prefs: { url: '/prefs', comp: 'user-prefs' },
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

/** The state whose path is longest: the views panel reserves its height. */
export const DEEPEST = Object.keys(STATES).reduce((deepest, name) =>
  pathOf(name).length > pathOf(deepest).length ? name : deepest,
);

// Layout: top-level states in one row in declaration order, children stacked inside their parent at its full inner width, the spare room shared out as even gutters.

export const VIEW_WIDTH = 680;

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
    depth: Math.min(4, name.split('.').length),
  }));

/** A `<ui-view>` box in the views panel; `phase` drives its enter and leave transitions. */
export interface NestedView {
  key: number;
  name: string;
  phase: 'enter' | 'in' | 'leave';
}

// The signal shared by the Map and the hero glints: the Map writes it, the glints read it.

type FlareListener = (name: string, amount: number) => void;

const flareListeners = new Set<FlareListener>();

export const mapSignal = reactive({
  current: INITIAL_STATE,
  paused: false,
  mapVisible: false,
  heroVisible: false,
});

/** A state just entered lights its flame for a moment. */
export function flare(name: string, amount = 1) {
  for (const listener of flareListeners) listener(name, amount);
}

export function onFlare(listener: FlareListener): () => void {
  flareListeners.add(listener);

  return () => flareListeners.delete(listener);
}
