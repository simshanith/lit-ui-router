import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { createServerRouter } from '../src/index.ts';
import type { MountConfig, SimulateLoader, Verdict } from '../src/index.ts';
import { createSimulateStrategy } from '../src/strategies-simulate-router.ts';
import { urlPatternCompiler } from '../src/url-pattern-server.ts';
import { urlPattern } from '../src/url-pattern.ts';
import { createRuntimeServerRouter } from './router-kind.ts';

// #3009's differences between the routers, as the verdicts a mount with urlPattern() urls answers on each strategy entry.

const LOADERS = {
  simulate: () => import('../src/strategies-simulate.ts'),
  'simulate-router': () =>
    Promise.resolve({
      simulateStrategy: createSimulateStrategy(createRuntimeServerRouter),
    }),
  'simulate-runtime': () => import('../src/strategies-simulate-runtime.ts'),
} satisfies Record<string, SimulateLoader>;

type Answers = Record<'matcher' | 'core' | 'runtime', Verdict>;

// The two runtime entries must agree, so they share a column. A matcher mount runs no setup.
const verdicts = async (
  { setup, ...mount }: Partial<MountConfig>,
  path = '/go',
): Promise<Answers> => {
  const config: MountConfig = {
    routes: [],
    urlPattern: urlPatternCompiler,
    ...mount,
  };

  const mounted: MountConfig = { ...config, strategy: 'simulate' };

  if (setup) mounted.setup = setup;

  const simulated = (simulate: SimulateLoader) =>
    createServerRouter({ mounts: { '/app': mounted }, simulate }).resolve(
      `/app${path}`,
    );

  const runtime = await simulated(LOADERS['simulate-runtime']);
  assert.deepEqual(await simulated(LOADERS['simulate-router']), runtime);

  return {
    matcher: await createServerRouter({ mounts: { '/app': config } }).resolve(
      `/app${path}`,
    ),
    core: await simulated(LOADERS.simulate),
    runtime,
  };
};

const redirect = (location: string, status: 302 | 308 = 302): Verdict => ({
  kind: 'redirect',
  mount: '/app',
  location,
  status,
});

const SHELL: Verdict = { kind: 'shell', mount: '/app' };

const everywhere = (verdict: Verdict): Answers => ({
  matcher: verdict,
  core: verdict,
  runtime: verdict,
});

const slashed = (pages: 'always' | 'never'): MountConfig['config'] => ({
  strict: false,
  trailingSlash: { pages },
});

const typed = (type: string) => ({
  name: 'b',
  url: urlPattern('/b/:f'),
  params: { f: { type } },
});

const typedRedirect = (
  type: string,
  value: number | boolean,
): Partial<MountConfig> => ({
  routes: [
    typed(type),
    {
      name: 'go',
      url: '/go',
      redirectTo: { state: 'b', params: { f: value } },
    },
  ],
});

const digits = { name: 'a', url: urlPattern(String.raw`/a/:id(\d+)`) };

type Target = Exclude<Required<MountConfig>['redirects'][number]['to'], string>;

// Each way a mount can send /go to a target.
const WAYS = {
  'a data redirectTo': (target: Target): Partial<MountConfig> => ({
    routes: [
      typed('bool'),
      digits,
      { name: 'go', url: '/go', redirectTo: target },
    ],
  }),
  'a redirect rule': (target: Target): Partial<MountConfig> => ({
    routes: [typed('bool'), digits],
    redirects: [{ pattern: '/go', to: target }],
  }),
  'a setup hook': (target: Target): Partial<MountConfig> => ({
    routes: [typed('bool'), digits, { name: 'go', url: '/go' }],
    setup({ transitionService, stateService }) {
      transitionService.onBefore({ to: 'go' }, () =>
        stateService.target(target.state, target.params),
      );
    },
  }),
};

const toDigits = (id: string): Target => ({ state: 'a', params: { id } });

const TRUE: Target = { state: 'b', params: { f: true } };

describe('urlPattern() mounts on @uirouter/core and ui-router-runtime', () => {
  it('answer alike where the url formats on both', async () => {
    assert.deepEqual(
      await verdicts(typedRedirect('int', 7)),
      everywhere(redirect('/app/b/7')),
    );
  });

  for (const [way, mountTo] of Object.entries(WAYS)) {
    it(`redirect to a bool param's own url, from ${way}, on the runtime alone`, async () => {
      const { core, runtime } = await verdicts(mountTo(TRUE));

      assert.deepEqual(core, redirect('/app'));
      assert.deepEqual(runtime, redirect('/app/b/1'));
    });

    it(`answer the shell for a param the target's url refuses, from ${way}, on the runtime alone`, async () => {
      const taken = await verdicts(mountTo(toDigits('7')));
      assert.deepEqual(taken.core, redirect('/app/a/7'));
      assert.deepEqual(taken.runtime, taken.core);

      const refused = await verdicts(mountTo(toDigits('bad')));
      assert.deepEqual(refused.core, redirect('/app'));
      assert.deepEqual(refused.runtime, SHELL);
    });
  }

  // Core can't format the url, so its first load enters no state and the policy never runs.
  for (const [pages, path, canonical] of [
    ['always', '/b/1', '/b/1/'],
    ['always', '/b/0', '/b/0/'],
    ['always', '/b/true', '/b/true/'],
    ['never', '/b/1/', '/b/1'],
  ] as const)
    it(`respell a bool url on the runtime alone: pages '${pages}', ${path}`, async () => {
      const mount = (type: string): Partial<MountConfig> => ({
        routes: [typed(type)],
        config: slashed(pages),
      });

      const respelled = redirect(`/app${canonical}`, 308);

      assert.deepEqual(await verdicts(mount('bool'), path), {
        ...everywhere(respelled),
        core: SHELL,
      });

      // What the docs say to write instead; an int takes no 'true'.
      for (const type of path.includes('true') ? ['string'] : ['string', 'int'])
        assert.deepEqual(
          await verdicts(mount(type), path),
          everywhere(respelled),
        );

      assert.deepEqual(
        await verdicts(mount('bool'), canonical),
        everywhere(SHELL),
      );
    });

  it('respell the url that redirects to a param the target refuses on the runtime alone', async () => {
    const answered = await verdicts({
      ...WAYS['a data redirectTo'](toDigits('bad')),
      config: slashed('always'),
    });

    assert.deepEqual(answered, {
      ...everywhere(redirect('/app/go/', 308)),
      core: redirect('/app'),
    });
  });

  it('answer what the matcher does for a data redirectTo on the runtime alone', async () => {
    for (const target of [TRUE, toDigits('bad')]) {
      const { matcher, runtime } = await verdicts(
        WAYS['a data redirectTo'](target),
      );

      assert.deepEqual(runtime, matcher);
    }
  });
});
