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

// The install lands while a transition to users is still in flight.
const runPending = async ({
  engine,
  install,
}: LateEngine): Promise<string[]> => {
  const router = engine.create(true);
  router.stateRegistry.register({ name: 'home', url: '/home' });
  router.stateRegistry.register({ name: 'users', url: '/users?sort' });

  const { stateService, transitionService } = router;
  const trace = caseTrace(engine, router);
  await trace.outcome('go home', stateService.go('home'));

  let open = () => {};

  const gate = new Promise<void>((resolve) => (open = resolve));
  transitionService.onStart({ to: 'users' }, () => gate);
  const pending = stateService.go('users', { sort: 'name' });

  install(router);
  open();
  await trace.outcome('go users', pending);
  trace.where();

  await trace.outcome(
    'go users sort',
    stateService.go('users', { sort: 'age' }),
  );
  trace.where();
  trace.log('is sort', stateService.is('users', { sort: 'age' }));
  await settle();

  return trace.lines;
};

// A config param ahead of the url's: the refreshed params keep the compiled order.
const runOrder = async ({ engine, install }: LateEngine): Promise<string[]> => {
  const router = engine.create(true);
  router.stateRegistry.register({
    name: 'a',
    url: '/a?id',
    params: { flag: { value: 'on' } },
  });

  const trace = caseTrace(engine, router);
  await trace.outcome('go a', router.stateService.go('a', { id: '7' }));
  install(router);
  trace.log('keys', Object.keys(router.globals.params));
  await settle();

  return trace.lines;
};

// Recorded from @uirouter/core 6.1.2.
const EXPECTED_PENDING = [
  'go home resolved "home"',
  'go users resolved "users"',
  'at users {"#":null,"sort":"name"} /users?sort=name',
  'go users sort resolved "users"',
  'at users {"#":null,"sort":"age"} /users?sort=age',
  'is sort true',
];

// Recorded from @uirouter/core 6.1.2.
const EXPECTED_ORDER = ['go a resolved "a"', 'keys ["#","id","flag"]'];

for (const late of ENGINES) {
  describe(`differential: url rules installed late on ${late.engine.name}`, () => {
    it('refreshes the active path params', async () => {
      assert.deepEqual(await run(late), EXPECTED);
    });

    it('refreshes a transition in flight at install', async () => {
      assert.deepEqual(await runPending(late), EXPECTED_PENDING);
    });

    it('keeps the compiled param order', async () => {
      assert.deepEqual(await runOrder(late), EXPECTED_ORDER);
    });
  });
}
