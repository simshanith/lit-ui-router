import { describe, expect, it } from 'vitest';
import { DefType, UIRouter as CoreRouter } from '@uirouter/core';
import { stateParameters, UIRouter as RuntimeRouter } from 'ui-router-runtime';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import {
  CORE_CONFIG_LOCATION,
  parametersOf,
  RUNTIME_CONFIG_LOCATION,
  urlParametersOf,
} from '../state-params.ts';

const parent = { name: 'p', url: '/p/:x?q', params: { cfg: 'c' } };

const child = { name: 'p.absolute', url: '^/abs/:z', params: { own: 'o' } };

describe('on @uirouter/core', () => {
  const { stateRegistry } = new CoreRouter();
  stateRegistry.register(parent);
  const state = stateRegistry.register(child);

  it('spells the config location as core does', () => {
    expect(DefType.CONFIG).toBe(2);
    expect(CORE_CONFIG_LOCATION).toBe(DefType.CONFIG);
  });

  it('walks the params StateObject.parameters() returns', () => {
    const params = parametersOf(state);
    const expected = state.parameters();

    expect(params).toHaveLength(expected.length);
    expect(params.every((param, index) => param === expected[index])).toBe(
      true,
    );
  });

  it('leaves the config params out of the url walk', () => {
    expect(urlParametersOf(state).map(({ id }) => id)).toEqual(['x', 'q', 'z']);
  });
});

describe('on ui-router-runtime', () => {
  const router = new RuntimeRouter();
  // the runtime compiles state urls only once a url plugin is installed
  router.plugin(urlRulesPlugin);
  const { stateRegistry } = router;
  stateRegistry.register(parent);
  const state = stateRegistry.register(child);

  it('spells the config location as the runtime does', () => {
    const cfg = parametersOf(state).find(({ id }) => id === 'cfg');

    expect(cfg?.location).toBe('config');
    expect(RUNTIME_CONFIG_LOCATION).toBe(cfg?.location);
  });

  it('walks the params stateParameters() returns', () => {
    const params = parametersOf(state);
    const expected = stateParameters(state);

    expect(params).toHaveLength(expected.length);
    expect(params.every((param, index) => param === expected[index])).toBe(
      true,
    );
  });

  it('leaves the config params out of the url walk', () => {
    expect(urlParametersOf(state).map(({ id }) => id)).toEqual(['x', 'q', 'z']);
  });
});
