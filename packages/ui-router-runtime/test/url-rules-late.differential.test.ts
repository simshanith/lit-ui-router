import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { caseTrace, oracle, settle } from './engine-router.ts';
import type { RouterEngine, RouterUnderTest } from './engine-router.ts';
import { memoryLocationPlugin } from '../src/memory-location.ts';
import { UIRouter } from '../src/router.ts';
import { urlRulesPlugin } from '../src/rules.ts';

// urlRulesPlugin installed after the router's first transition: the active
// path then carries the params the state urls declare, as core's always does.

interface LateEngine {
  readonly engine: RouterEngine;
  /** Installs url rules; core's router has them from the start. */
  install(router: RouterUnderTest): void;
}

const ENGINES: readonly LateEngine[] = [
  { engine: oracle, install() {} },
  {
    engine: {
      ...oracle,
      name: 'runtime (url rules after the first transition)',
      create(html5Mode) {
        const router = new UIRouter();
        router.plugin(memoryLocationPlugin, { html5Mode });

        // SAFETY: the case reads urlService's rules only after install().
        return router as RouterUnderTest;
      },
    },
    install(router) {
      router.plugin(urlRulesPlugin);
    },
  },
];

const run = async ({ engine, install }: LateEngine): Promise<string[]> => {
  const router = engine.create(true);
  router.stateRegistry.register({ name: 'home', url: '/home' });
  router.stateRegistry.register({ name: 'users', url: '/users?sort' });
  router.stateRegistry.register({ name: 'users.user', url: '/{id:int}' });

  const { stateService } = router;
  const trace = caseTrace(engine, router);

  await trace.outcome('go users', stateService.go('users'));
  trace.log('current', router.globals.current.name);

  install(router);
  trace.log('installed', Object.keys(router.globals.params));
  trace.attempt('href .', () => stateService.href('.', { sort: 'name' }));

  await trace.outcome(
    'go users sort',
    stateService.go('users', { sort: 'name' }),
  );
  trace.where();
  trace.log('is sort', stateService.is('users', { sort: 'name' }));

  await trace.outcome(
    'go users.user',
    stateService.go('users.user', { id: 5 }),
  );
  trace.where();

  await trace.outcome('go ^', stateService.go('^'));
  trace.where();
  await settle();

  return trace.lines;
};

// Recorded from @uirouter/core 6.1.2.
const EXPECTED = [
  'go users resolved "users"',
  'current "users"',
  'installed ["#","sort"]',
  'href . "/users?sort=name"',
  'go users sort resolved "users"',
  'at users {"#":null,"sort":"name"} /users?sort=name',
  'is sort true',
  'go users.user resolved "users.user"',
  'at users.user {"#":null,"sort":"name","id":5} /users/5?sort=name',
  'go ^ resolved "users"',
  'at users {"#":null,"sort":"name"} /users?sort=name',
];

for (const late of ENGINES) {
  describe(`differential: url rules installed late on ${late.engine.name}`, () => {
    it('refreshes the active path params', async () => {
      assert.deepEqual(await run(late), EXPECTED);
    });
  });
}
