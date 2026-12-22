import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { resolvesPlugin } from '../src/resolve-context.ts';

import { caseTrace, oracle, runtime, settle } from './engine-router.ts';
import type { RouterEngine } from './engine-router.ts';

// Core's dispose() leaves its built-in hooks registered, and their not-current
// checks reject a transition in flight; the resolves plugin's have to stay too.

const ENGINES: RouterEngine[] = [
  oracle,
  {
    ...runtime,
    name: 'runtime with resolves',
    create(html5Mode) {
      const router = runtime.create(html5Mode);
      router.plugin(resolvesPlugin);

      return router;
    },
  },
];

const EXPECTED = [
  'go rejected ABORTED UIRouter instance #N has been stopped (disposed)',
  'current ""',
];

for (const engine of ENGINES)
  describe(`differential: dispose with a transition in flight on ${engine.name}`, () => {
    for (const { label, resolve, microtasks } of [
      { label: 'right after go()', microtasks: 0 },
      { label: 'a microtask after go()', microtasks: 1 },
      {
        label: 'right after go() to a state with a resolve',
        resolve: { value: () => 'resolved' },
        microtasks: 0,
      },
      {
        label: 'while a resolve is pending',
        resolve: { value: settle },
        microtasks: 5,
      },
    ])
      it(label, async () => {
        const router = engine.create(true);
        const trace = caseTrace(engine, router);
        router.stateRegistry.register({ name: 'home', resolve });

        router.transitionService.onSuccess({}, () => {
          trace.log('success');

          return undefined;
        });

        const outcome = trace.outcome('go', router.stateService.go('home'));

        for (let i = 0; i < microtasks; i++) await Promise.resolve();

        router.dispose();
        await outcome;
        await settle();
        trace.log('current', router.globals.current.name);

        assert.deepEqual(
          trace.lines.map((line) => line.replace(/#\d+/, '#N')),
          EXPECTED,
        );
      });
  });
