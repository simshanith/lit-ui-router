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

  it('takes an aria-label in place of its title', () => {
    const doc = parseHtml(
      `<!doctype html><body>${renderMapSvg(layout, [], { label: 'The mail app' })}</body>`,
    );

    expect(getByRole(doc.body, 'img', { name: 'The mail app' })).toBeTruthy();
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
