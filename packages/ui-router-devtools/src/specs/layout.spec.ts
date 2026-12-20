import { describe, expect, it, vi } from 'vitest';

import { stressStates } from '../../demo/stress.ts';
import {
  FONT_MONO,
  layoutNested,
  monoWidth,
  ZOOMS,
  type MapState,
  type Measure,
} from '../element/layout.ts';
import { METRICS, SMALL_METRICS, type Size } from '../element/pack.ts';
import type { Rect } from '../element/route.ts';

// Eight pixels a character, whatever the font, so every width below is known.
const measure: Measure = (text) => text.length * 8;

const ROOMY: Size = { width: 960, height: 480 };

const of = (name: string): MapState => ({
  name,
  parent: name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : null,
});

const APP = [
  'app',
  'app.home',
  'app.mail',
  'app.mail.inbox',
  'app.mail.compose',
  'app.prefs',
].map(of);

const STRESS = stressStates().map((state) => of(state.name ?? ''));

const inside = (inner: Rect, outer: Rect): boolean =>
  inner.x >= outer.x &&
  inner.y >= outer.y &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y + inner.height <= outer.y + outer.height;

describe('layoutNested', () => {
  it('draws every state of a tree that fits, each inside its parent', () => {
    const layout = layoutNested({ states: APP, size: ROOMY, measure });

    expect(layout.rung).toBe('expanded');
    expect([...layout.rects.keys()].sort()).toEqual(
      APP.map((s) => s.name).sort(),
    );

    for (const state of APP)
      if (state.parent)
        expect(
          inside(
            layout.rects.get(state.name)!,
            layout.rects.get(state.parent)!,
          ),
        ).toBe(true);

    expect(layout.open).toEqual(new Set(['app', 'app.mail']));
  });

  it('lists the drawn boxes in tree order with their depth and place among siblings', () => {
    const { rows } = layoutNested({ states: APP, size: ROOMY, measure });

    expect(
      rows.map(({ state, depth, setsize, posinset, hasChildren }) => [
        state.name,
        depth,
        posinset,
        setsize,
        hasChildren,
      ]),
    ).toEqual([
      ['app', 1, 1, 1, true],
      ['app.home', 2, 1, 3, false],
      ['app.mail', 2, 2, 3, true],
      ['app.mail.inbox', 3, 1, 2, false],
      ['app.mail.compose', 3, 2, 2, false],
      ['app.prefs', 2, 3, 3, false],
    ]);
  });

  it('sizes a leaf from its measured name, in the monospace face it was given', () => {
    const spy = vi.fn(measure);

    const layout = layoutNested({
      states: APP,
      size: ROOMY,
      measure: spy,
      family: 'Mono',
    });

    expect(spy).toHaveBeenCalledWith('compose', '400 12px Mono');

    // Padding and glyph take 36px; the name is seven characters of eight; the packer keeps a 4px grid.
    expect(layout.rects.get('app.mail.compose')).toMatchObject({
      width: 92,
      height: METRICS.head,
    });
  });

  it('measures the current state in bold', () => {
    const spy = vi.fn(measure);

    layoutNested({
      states: APP,
      size: ROOMY,
      measure: spy,
      current: 'app.home',
    });

    expect(spy).toHaveBeenCalledWith('home', `700 12px ${FONT_MONO}`);
  });

  it('closes a compound folded by hand, and keeps its count in the header', () => {
    const open = layoutNested({ states: APP, size: ROOMY, measure });

    const folded = layoutNested({
      states: APP,
      size: ROOMY,
      measure,
      folds: new Map([['app.mail', false]]),
    });

    expect(folded.rects.has('app.mail.inbox')).toBe(false);
    expect(folded.open.has('app.mail')).toBe(false);
    expect(folded.rects.get('app.mail')!.height).toBe(METRICS.head);
    // Closed, the compound is its header alone, narrower than the box round its children.
    expect(folded.rects.get('app.mail')!.width).toBeLessThan(
      open.rects.get('app.mail')!.width,
    );
  });

  it('steps down the fit ladder for a small room and keeps the current state drawn', () => {
    const current = 'orders.archive.year.month.day.entry';

    const layout = layoutNested({
      states: STRESS,
      size: { width: 480, height: 240 },
      measure,
      current,
    });

    expect(layout.rung).not.toBe('expanded');
    expect(layout.rects.has(current)).toBe(true);
    expect(layout.rects.size).toBeLessThan(STRESS.length);
  });

  it('enlarges the type in a large room only when asked', () => {
    const states = APP.slice(0, 2);
    const room = { width: 1600, height: 900 };

    expect(layoutNested({ states, size: room, measure }).rung).toBe('expanded');
    expect(
      layoutNested({ states, size: room, measure, enlarge: true }).rung,
    ).toBe('large');
  });

  it('draws at a zoom step in place of the fitted type size', () => {
    const layout = layoutNested({ states: APP, size: ROOMY, measure, zoom: 0 });

    expect(layout.metrics).toBe(SMALL_METRICS);
    expect(layout.step).toBe(ZOOMS.indexOf(SMALL_METRICS));
  });

  it('mirrors the boxes for a right-to-left page', () => {
    const ltr = layoutNested({ states: APP, size: ROOMY, measure });
    const rtl = layoutNested({ states: APP, size: ROOMY, measure, rtl: true });
    const home = ltr.rects.get('app.home')!;

    expect(rtl.rects.get('app.home')).toEqual({
      ...home,
      x: ltr.placed.width - home.x - home.width,
    });
  });

  it('treats a parent that names no state as the top level', () => {
    const layout = layoutNested({
      states: [{ name: 'orphan', parent: 'gone' }, { name: 'root' }],
      size: ROOMY,
      measure,
    });

    expect(layout.rows.map((row) => [row.state.name, row.depth])).toEqual([
      ['orphan', 1],
      ['root', 1],
    ]);
  });

  it('lays out no states as an empty figure', () => {
    const empty = layoutNested({ states: [], size: ROOMY, measure });

    expect(empty.rects.size).toBe(0);
    expect(empty.rows).toEqual([]);
  });
});

describe('monoWidth', () => {
  it('estimates six tenths of the font size a character', () => {
    expect(monoWidth('abcd', '400 10px monospace')).toBe(24);
    expect(monoWidth('abcd', `700 20px ${FONT_MONO}`)).toBe(48);
  });

  it('takes twelve pixels for a font that names no pixel size', () => {
    expect(monoWidth('abcd', '1em monospace')).toBeCloseTo(28.8);
  });
});
