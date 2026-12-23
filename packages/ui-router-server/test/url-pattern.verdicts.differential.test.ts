import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createServerRouter } from '../src/index.ts';
import type { MountConfig, SimulateLoader } from '../src/index.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-runtime.ts';
import { urlPatternCompiler } from '../src/url-pattern-server.ts';
import { urlPattern } from '../src/url-pattern.ts';
import { createRuntimeServerRouter } from './router-kind.ts';

// #3009's differences between the routers, as the verdicts a 'simulate' mount with urlPattern() urls answers.

const core: SimulateLoader = () => import('../src/strategies-simulate.ts');

const runtime: SimulateLoader = () =>
  Promise.resolve({
    simulateStrategy: createSimulateStrategy(createRuntimeServerRouter),
  });

const verdicts = async (mount: Partial<MountConfig>) => {
  const answer = (simulate: SimulateLoader) =>
    createServerRouter({
      mounts: {
        '/app': {
          routes: [],
          strategy: 'simulate',
          urlPattern: urlPatternCompiler,
          ...mount,
        },
      },
      simulate,
    }).resolve('/app/go');

  return { core: await answer(core), runtime: await answer(runtime) };
};

const redirect = (location: string) => ({
  kind: 'redirect',
  mount: '/app',
  location,
  status: 302,
});

const SHELL = { kind: 'shell', mount: '/app' };

const typedRedirect = (
  type: string,
  value: number | boolean,
): Partial<MountConfig> => ({
  routes: [
    { name: 'b', url: urlPattern('/b/:f'), params: { f: { type } } },
    {
      name: 'go',
      url: '/go',
      redirectTo: { state: 'b', params: { f: value } },
    },
  ],
});

const guardedTo = (id: string): Partial<MountConfig> => {
  const setup: MountConfig['setup'] = ({ transitionService, stateService }) => {
    transitionService.onBefore({ to: 'go' }, () =>
      stateService.target('a', { id }),
    );
  };

  return {
    routes: [
      { name: 'a', url: urlPattern(String.raw`/a/:id(\d+)`) },
      { name: 'go', url: '/go' },
    ],
    setup,
  };
};

describe('urlPattern() mounts on @uirouter/core and ui-router-runtime', () => {
  it('answer alike where the url formats on both', async () => {
    assert.deepEqual(await verdicts(typedRedirect('int', 7)), {
      core: redirect('/app/b/7'),
      runtime: redirect('/app/b/7'),
    });
    assert.deepEqual(await verdicts(guardedTo('7')), {
      core: redirect('/app/a/7'),
      runtime: redirect('/app/a/7'),
    });
  });

  it("redirect to a bool param's own url on the runtime alone", async () => {
    assert.deepEqual(await verdicts(typedRedirect('bool', true)), {
      core: redirect('/app'),
      runtime: redirect('/app/b/1'),
    });
  });

  it('answer the shell for a target param the url refuses on the runtime alone', async () => {
    assert.deepEqual(await verdicts(guardedTo('bad')), {
      core: redirect('/app'),
      runtime: SHELL,
    });
  });
});
