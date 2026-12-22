import { getByRole } from '@testing-library/dom';
import { describe, expect, it } from 'vitest';

import { parseHtml } from '@tools/lit-test-env/parse-html.ts';

import {
  layoutNested,
  type MapState,
  type Measure,
} from '../element/layout.ts';
import { renderMapSvg, type MapSvgEdge } from '../element/map-svg.ts';

const measure: Measure = (text) => text.length * 8;

const of = (name: string, rest: Partial<MapState> = {}): MapState => ({
  name,
  parent: name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : null,
  ...rest,
});

const STATES = [
  of('app'),
  of('app.home'),
  of('app.mail', { redirects: true, redirectTo: 'app.mail.inbox' }),
  of('app.mail.inbox'),
  of('app.mail.compose'),
  of('app.prefs', { abstract: true }),
  of('app.prefs.account'),
  of('app.reports.**', { parent: 'app', future: true }),
];

const layout = layoutNested({
  states: STATES,
  size: { width: 960, height: 480 },
  measure,
  current: 'app.mail.inbox',
  folds: new Map([['app.prefs', false]]),
});

const EDGES: MapSvgEdge[] = [
  { from: 'app.home', to: 'app.mail.inbox' },
  { from: 'app.mail', to: 'app.mail.inbox', style: 'redirect' },
  { from: 'app.home', to: 'app.home' },
  // Its end is inside the closed `prefs`, so it is drawn to `prefs`.
  { from: 'app.home', to: 'app.prefs.account', style: 'fault' },
];

const figure = (edges: MapSvgEdge[] = EDGES, options = {}) => {
  const doc = parseHtml(
    `<!doctype html><body>${renderMapSvg(layout, edges, { measure, ...options })}</body>`,
  );

  return getByRole(doc.body, 'img', { name: 'State map' });
};

const draw = (at: typeof layout, edges: MapSvgEdge[] = []) =>
  getByRole(
    parseHtml(
      `<!doctype html><body>${renderMapSvg(at, edges, { measure })}</body>`,
    ).body,
    'img',
    { name: 'State map' },
  );

// A role="img" figure's parts are presentational, so they are found by element and class.
const parts = (root: Element, selector: string) => [
  ...root.querySelectorAll(selector),
];

describe('renderMapSvg', () => {
  it('is an image named by its title and described by the tree in words', () => {
    const svg = figure();

    expect(svg.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(svg.querySelector('desc')?.textContent).toBe(
      'States: app (home, mail (inbox, compose), prefs (1 more inside), reports). ' +
        'Edges: app.home to app.mail.inbox; app.mail to app.mail.inbox, redirect; app.home to itself; app.home to app.prefs, fault.',
    );
  });

  it('takes an aria-label in place of its title, and titles itself the same', () => {
    const doc = parseHtml(
      `<!doctype html><body>${renderMapSvg(layout, [], { label: 'The mail app' })}</body>`,
    );

    const svg = getByRole(doc.body, 'img', { name: 'The mail app' });

    expect(svg.querySelector('title')?.textContent).toBe('The mail app');
  });

  it('says so when it has no states', () => {
    const empty = layoutNested({
      states: [],
      size: { width: 200, height: 100 },
      measure,
    });

    expect(draw(empty).querySelector('desc')?.textContent).toBe('No states.');
  });

  it('draws a box per drawn state with its depth, kind and role', () => {
    const boxes = parts(figure(), 'g.box');

    expect(
      boxes.map((box) => [
        box.getAttribute('data-name'),
        box.querySelector('.name')?.textContent,
        [...box.classList].filter((c) => c !== 'box'),
      ]),
    ).toEqual([
      ['app', 'app', ['d1', 'open', 'role-ancestor']],
      ['app.home', 'home', ['d2', 'leaf', 'role-inactive']],
      ['app.mail', 'mail', ['d2', 'open', 'role-ancestor']],
      ['app.mail.inbox', 'inbox', ['d3', 'leaf', 'role-current']],
      ['app.mail.compose', 'compose', ['d3', 'leaf', 'role-inactive']],
      ['app.prefs', 'prefs', ['d2', 'collapsed', 'role-inactive']],
      ['app.reports.**', 'reports', ['d2', 'leaf', 'role-future', 'future']],
    ]);
  });

  it('gives each box a frame and a glyph, a closed one its count and stack, a lazy one its tag', () => {
    const svg = figure();

    const box = (name: string) =>
      svg.querySelector(`g.box[data-name="${name}"]`)!;

    for (const each of parts(svg, 'g.box')) {
      expect(each.querySelector('rect.frame')).not.toBeNull();
      expect(each.querySelector('g.glyph')).not.toBeNull();
    }

    expect(box('app.prefs').querySelector('.count')?.textContent).toBe('1');
    expect(box('app.prefs').querySelector('rect.stack')).not.toBeNull();
    expect(box('app.reports.**').querySelector('.tag')?.textContent).toBe(
      'LAZY',
    );
    expect(
      box('app.mail.inbox').querySelector('.name')?.getAttribute('font-weight'),
    ).toBe('700');
    // `mail` redirects to `inbox`, its default child, which gets the initial mark beside it.
    expect(box('app.mail.inbox').querySelector('g.initial')).not.toBeNull();
    expect(box('app.mail').querySelector('g.mark-initial')).not.toBeNull();
  });

  it('draws each edge as a halo, a line and a head, with its style and kind', () => {
    const edges = parts(figure(), 'g.edges > g.edge');

    expect(edges.map((edge) => [...edge.classList])).toEqual([
      ['edge', 'edge-ok', 'w2'],
      ['edge', 'edge-redirect', 'w2'],
      ['edge', 'edge-ok', 'w2', 'loop'],
      ['edge', 'edge-fault', 'w2'],
    ]);

    for (const edge of edges) {
      expect(parts(edge, 'path.halo')).toHaveLength(1);
      expect(parts(edge, 'path.line')).toHaveLength(1);
      expect(parts(edge, 'path.head').length).toBeGreaterThan(0);
      expect(edge.querySelector('path.line')?.getAttribute('d')).toMatch(/^M/);
    }
  });

  it('weights an edge by its count', () => {
    const edges = parts(
      figure([
        { from: 'app.home', to: 'app.mail.compose', count: 1 },
        { from: 'app.mail.compose', to: 'app.home', count: 5 },
      ]),
      'g.edge',
    );

    expect(edges.map((edge) => edge.classList.contains('w1'))).toEqual([
      true,
      false,
    ]);
    expect(edges[1].classList.contains('w3')).toBe(true);
  });

  it('leaves out an edge to a state it does not know', () => {
    expect(
      parts(figure([{ from: 'app.home', to: 'nowhere' }]), 'g.edge'),
    ).toHaveLength(0);
  });

  it('colours through the --uird- tokens, with the panel values as fallbacks', () => {
    const svg = figure();

    expect(svg.getAttribute('style')).toContain(
      '--map-surface: var(--uird-surface, light-dark(oklch(99% 0 none), oklch(19% 0 none)))',
    );
    expect(svg.querySelector('style')).toBeNull();
    expect(
      svg.querySelector('g.box[data-name="app.home"]')?.getAttribute('style'),
    ).toBe('--map-id: var(--map-depth-2)');
  });

  it('mirrors a right-to-left figure: text anchors, the closed fold, the lead and the tag', () => {
    const rtl = layoutNested({
      states: STATES,
      size: { width: 960, height: 480 },
      measure,
      current: 'app.mail.inbox',
      folds: new Map([['app.prefs', false]]),
      rtl: true,
    });

    const svg = draw(rtl);

    const box = (name: string) =>
      svg.querySelector(`g.box[data-name="${name}"]`)!;

    expect(
      box('app.home').querySelector('.name')?.getAttribute('text-anchor'),
    ).toBe('end');
    expect(
      box('app.prefs').querySelector('g.fold polyline')?.getAttribute('points'),
    ).toBe('7.5,2.5 4,6 7.5,9.5');
    expect(
      box('app.mail.inbox')
        .querySelector('g.initial')
        ?.getAttribute('transform'),
    ).toMatch(/scale\(-1 1\)$/);
    expect(
      box('app.reports.**').querySelector('.tag')?.getAttribute('text-anchor'),
    ).toBe('start');
  });

  it('draws a single-child chain as merged headers led by a chevron', () => {
    const chain = layoutNested({
      states: ['a', 'a.b', 'a.b.c', 'a.b.c.d', 'a.b.c.e'].map((name) =>
        of(name),
      ),
      size: { width: 200, height: 120 },
      measure,
      current: 'a.b.c.d',
    });

    const svg = draw(chain);

    const box = (name: string) =>
      svg.querySelector(`g.box[data-name="${name}"]`)!;

    expect(chain.rung).toBe('merged');
    expect(box('a').classList.contains('merging')).toBe(true);
    expect(box('a').querySelector('.chevron')?.textContent).toBe('›');
    // A merged header shares the frame of the box it leads into.
    expect(box('a.b').classList.contains('merged')).toBe(true);
    expect(box('a.b').querySelector('rect.frame')).toBeNull();
  });

  it('leaves the marks off a merging header, which has room only for its name and chevron', () => {
    const chain = layoutNested({
      states: [
        of('a', { sticky: true, dsr: { default: null } }),
        ...['a.b', 'a.b.c', 'a.b.c.d', 'a.b.c.e'].map((name) => of(name)),
      ],
      size: { width: 200, height: 120 },
      measure,
      current: 'a.b.c.d',
    });

    const a = draw(chain).querySelector('g.box[data-name="a"]')!;

    expect(a.classList.contains('merging')).toBe(true);
    expect(a.querySelector('g.mark')).toBeNull();
  });

  it("sets a lazy state's tag clear of its marks", () => {
    const lazy = layoutNested({
      states: [
        of('app'),
        of('app.admin.**', { parent: 'app', future: true, sticky: true }),
      ],
      size: { width: 960, height: 480 },
      measure,
    });

    const box = draw(lazy).querySelector('g.box[data-name="app.admin.**"]')!;

    expect(box.querySelector('g.mark-sticky')).not.toBeNull();
    expect(box.querySelector('.tag')?.textContent).toBe('LAZY');
  });

  it('caps an end drawn to a closed compound across the line it enters on', () => {
    const side = layoutNested({
      states: [of('x'), of('y'), of('y.z')],
      size: { width: 600, height: 60 },
      measure,
      folds: new Map([['y', false]]),
    });

    const cap = draw(side, [{ from: 'x', to: 'y.z' }]).querySelector(
      'path.cap',
    );

    expect(cap?.getAttribute('d')).toMatch(/^M[\d.]+ [\d.]+v8$/);
  });

  it('draws a dotted straight line when no route gets through', () => {
    const names = ['s', 't', 'n', 'e', 'so', 'w'];

    const open = layoutNested({
      states: names.map((name) => of(name)),
      size: { width: 600, height: 300 },
      measure,
    });

    // Four thin boxes wall `t` in, as the router's own fallback case does.
    const walled = {
      ...open,
      rects: new Map([
        ['s', { x: 0, y: 0, width: 40, height: 24 }],
        ['t', { x: 200, y: 100, width: 60, height: 24 }],
        ['n', { x: 190, y: 92, width: 80, height: 4 }],
        ['e', { x: 264, y: 92, width: 4, height: 40 }],
        ['so', { x: 190, y: 128, width: 80, height: 4 }],
        ['w', { x: 192, y: 92, width: 4, height: 40 }],
      ]),
    };

    const edge = draw(walled, [{ from: 's', to: 't' }]).querySelector('g.edge');

    expect([...edge!.classList]).toEqual(['edge', 'edge-ok', 'w2', 'fallback']);
    expect(
      edge?.querySelector('path.line')?.getAttribute('stroke-dasharray'),
    ).toBe('1 3');
  });

  it('escapes names and text', () => {
    const svg = renderMapSvg(
      layoutNested({
        states: [{ name: 'a<b>&"c' }],
        size: { width: 400, height: 200 },
        measure,
      }),
      [],
      { title: 'x < y', measure },
    );

    const doc = parseHtml(`<!doctype html><body>${svg}</body>`);
    const img = getByRole(doc.body, 'img', { name: 'x < y' });

    expect(img.querySelector('.name')?.textContent).toBe('a<b>&"c');
  });
});
