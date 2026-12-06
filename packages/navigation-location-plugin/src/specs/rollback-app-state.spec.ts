/// <reference types="vitest/globals" />

import { ROLLBACK_INDEX_KEY } from '../rollback.js';
import {
  type Probe,
  createProbe,
  pushStateVariant,
  settle,
} from './rollback-harness.js';

describe(`history.state under ${pushStateVariant.name}`, () => {
  let probe: Probe;

  beforeEach(async () => {
    probe = await createProbe(pushStateVariant);
    history.replaceState({ ...history.state, app: 1 }, '');
  });

  afterEach(() => probe.dispose());

  it('keeps app state on the entry a rollback returns to', async () => {
    probe.router.urlService.url('/probe/locked', false);
    await vi.waitFor(() => expect(probe.started).toContain('locked'));
    await settle(probe.router);

    expect(window.location.pathname).toBe('/probe/a');
    expect(history.state).toMatchObject({ app: 1 });
  });

  it('keeps app state through a router replace', async () => {
    await probe.router.stateService.go('b', {}, { location: 'replace' });
    await settle(probe.router);

    expect(window.location.pathname).toBe('/probe/b');
    expect(history.state).toMatchObject({ app: 1 });
  });

  it('namespaces its index beside app state', () => {
    expect(history.state).toEqual({ app: 1, [ROLLBACK_INDEX_KEY]: 1 });
  });

  it.each([
    ['a string', 'app-owned'],
    ['an array', ['app-owned']],
  ])('leaves %s as state alone', async (_, state) => {
    history.replaceState(state, '');
    probe.router.urlService.url('/probe/locked', false);
    await vi.waitFor(() => expect(probe.started).toContain('locked'));
    await settle(probe.router);

    expect(window.location.pathname).toBe('/probe/a');
    expect(history.state).toEqual(state);
  });
});

describe(`unstamped entries under ${pushStateVariant.name}`, () => {
  let probe: Probe | undefined;

  afterEach(() => {
    probe?.dispose();
    probe = undefined;
  });

  it('leaves non-object state at install alone', async () => {
    history.replaceState('app-owned', '');
    probe = await createProbe(pushStateVariant);

    // The entry left behind keeps its state; the router's push is the next index.
    expect(history.state).toEqual({ [ROLLBACK_INDEX_KEY]: 1 });
  });

  it.each([
    ['a string', 'app-owned'],
    ['an array', ['app-owned']],
  ])(
    'stamps a router replace over %s as state, as core replaces it',
    async (_, state) => {
      probe = await createProbe(pushStateVariant);
      history.replaceState(state, '');

      await probe.router.stateService.go('b', {}, { location: 'replace' });
      await settle(probe.router);

      expect(history.state).toEqual({ [ROLLBACK_INDEX_KEY]: 1 });
    },
  );

  it('falls back to core’s replace from an entry the router didn’t write', async () => {
    probe = await createProbe(pushStateVariant);

    history.pushState(null, '', '/probe/locked');
    history.replaceState('app-owned', '');
    probe.router.urlService.sync();
    await vi.waitFor(() => expect(probe!.started).toContain('locked'));
    await settle(probe.router);

    expect(window.location.pathname).toBe('/probe/a');
  });
});
