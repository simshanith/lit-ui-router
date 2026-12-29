import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';

import { LAYOUT } from '@www/release-diffs.lit-ui-router.dev/layout';
import { Window } from 'happy-dom';

import {
  type DiffRouter,
  diffRouter,
  type PairParams,
} from '../releases/release-diff-router.ts';

const ORIGIN = 'https://host.test';

const PAGE = '/releases/lit-ui-router/diff/1.9.0...1.10.0';

const PAIR: PairParams = { pkg: 'lit-ui-router', from: '1.9.0', to: '1.10.0' };

// The globals the push-state location and the router read; node has none of them.
const GLOBALS = [
  'document',
  'location',
  'history',
  'addEventListener',
  'removeEventListener',
] as const;

describe('the diff page router', () => {
  let window: Window;
  let presets: string[];

  /** The page at `path`, its router started and settled. */
  const open = async (path: string, pair = PAIR): Promise<DiffRouter> => {
    window.happyDOM.setURL(`${ORIGIN}${path}`);
    const router = diffRouter(pair);

    router.start((preset) => presets.push(preset));
    await wait();

    return router;
  };

  const choose = async (
    router: DiffRouter,
    preset: Parameters<DiffRouter['choose']>[0],
  ): Promise<void> => {
    router.choose(preset);
    await wait();
  };

  const url = (): string => window.location.href.slice(ORIGIN.length);

  beforeEach(() => {
    window = new Window({ url: ORIGIN });
    presets = [];
    Object.assign(globalThis, {
      document: window.document,
      location: window.location,
      history: window.history,
      addEventListener: window.addEventListener.bind(window),
      removeEventListener: window.removeEventListener.bind(window),
    });
  });

  afterEach(async () => {
    for (const name of GLOBALS) Reflect.deleteProperty(globalThis, name);

    await window.happyDOM.close();
  });

  for (const [query, preset] of [
    ['', 'src'],
    ['?files=src', 'src'],
    ['?files=types', 'types'],
    ['?files=all&utm=1', 'all'],
    ['?files=js#file-dist/core.js', 'js'],
    // A preset the page doesn't know shows Source.
    ['?files=nope', 'src'],
  ])
    it(`reads ${preset} from /${query} and leaves the url alone`, async () => {
      await open(`${PAGE}/${query}`);
      assert.deepEqual(presets, [preset]);
      assert.equal(url(), `${PAGE}/${query}`);
    });

  it('names each chosen preset in the url, Source by none, without a history entry', async () => {
    const router = await open(`${PAGE}/`);
    const entries = window.history.length;

    await choose(router, 'types');
    assert.equal(url(), `${PAGE}/?files=types`);

    await choose(router, 'src');
    assert.equal(url(), `${PAGE}/`);

    // The preset already shown is an ignored transition.
    await choose(router, 'src');
    assert.deepEqual(presets, ['src', 'types', 'src']);
    assert.equal(window.history.length, entries);
  });

  it('spells the url it writes with the trailing slash', async () => {
    await choose(await open(PAGE), 'types');
    assert.equal(url(), `${PAGE}/?files=types`);
  });

  it('follows the browser to another url of the page', async () => {
    await open(`${PAGE}/`);
    window.happyDOM.setURL(`${ORIGIN}${PAGE}/?files=js`);
    window.dispatchEvent(new window.Event('popstate'));
    await wait();
    assert.deepEqual(presets, ['src', 'js']);
  });

  it('shows no preset at a url outside the page', async () => {
    await open('/releases/lit-ui-router/1.10.0/');
    assert.deepEqual(presets, []);
    assert.equal(url(), '/releases/lit-ui-router/1.10.0/');
  });

  it("names the pair's data routes, without the page's own preset", async () => {
    const router = await open(`${PAGE}/?files=all`);
    const base = `${ORIGIN}${PAGE}/${LAYOUT}`;

    assert.equal(router.dataUrl({ name: 'index' }).href, `${base}/index.json`);
    assert.equal(router.dataUrl({ name: 'patch' }).href, `${base}/patch`);
    assert.equal(
      router.dataUrl({ name: 'files', preset: 'types' }).href,
      `${base}/files/types`,
    );
  });

  it('encodes a scoped package and a build version in a data url', () => {
    const router = diffRouter({
      pkg: '@scope/pkg',
      from: '0.1.0-next.1',
      to: '1.0.0+b.2',
    });

    assert.equal(
      router.dataUrl({ name: 'patch' }).pathname,
      `/releases/%40scope%2Fpkg/diff/0.1.0-next.1...1.0.0%2Bb.2/${LAYOUT}/patch`,
    );
  });

  it('throws for a data route it has no url for, rather than asking for /null', () => {
    assert.throws(
      // @ts-expect-error -- a name outside DataRoute
      () => diffRouter(PAIR).dataUrl({ name: 'nope' }),
      /no url for releases\.package\.compare\.nope/,
    );
  });
});
