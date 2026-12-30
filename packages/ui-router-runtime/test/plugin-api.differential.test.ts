import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import * as core from '@uirouter/core';

import * as runtimeCompat from '../src/compat.ts';
import { UIRouter } from '../src/router.ts';

import { compatRuntime, coreOracle } from './core-spec-engine.ts';
import type { CoreSpecEngine } from './core-spec-engine.ts';

/* oxlint-disable anti-slop/no-chained-type-assertions -- core's types and the runtime's share no declared type, and the cases are written against core's */

// The plugin half of core's TransitionService, on a router of its own (#3050), and the helpers a core plugin imports.

// SAFETY: compat exports each name the cases read.
const compat = runtimeCompat as unknown as typeof core;

const { RUN } = core.TransitionHookPhase;

const { STATE } = core.TransitionHookScope;

type Callback = () => false | Promise<boolean>;

/** `_defineEvent()`'s arguments after `reverseSort`. */
type HandlingArgs = [
  getResultHandler?: core.GetResultHandler,
  getErrorHandler?: core.GetErrorHandler,
  synchronous?: boolean,
];

// SAFETY: compat claims core's surface, which the cases check.
const asCore = (router: UIRouter) => router as unknown as core.UIRouter;

const eventsOf = ({ transitionService }: core.UIRouter) =>
  transitionService._pluginapi._getEvents().map(({ name }) => name);

describe('differential: _definePathType() and _defineEvent()', () => {
  it('sort a plugin event in by phase, then order', () => {
    const typesOf = (engine: CoreSpecEngine) => {
      const router = asCore(engine.create(true));
      router.plugin(engine.StickyStatesPlugin);
      const api = router.transitionService._pluginapi;

      return JSON.stringify([api._getEvents(), api._getPathTypes()]);
    };

    assert.equal(typesOf(compatRuntime), typesOf(coreOracle));
  });

  it('run a plugin event with the handlers and the timing it names, or the defaults', async () => {
    const outcomes = async (engine: CoreSpecEngine) => {
      const seen: string[] = [];

      const go = async (callback: Callback, ...handling: HandlingArgs) => {
        const router = asCore(engine.create(true));
        const { stateRegistry, stateService, transitionService } = router;
        const api = transitionService._pluginapi;
        stateService.defaultErrorHandler(() => undefined);
        api._definePathType('visiting', STATE);
        api._definePathType('unset', STATE);
        const { visiting } = api._getPathTypes();
        api._defineEvent('onVisit', RUN, 250, visiting, false, ...handling);

        // SAFETY: _defineEvent() adds the registration method.
        const { onVisit } = transitionService as unknown as {
          onVisit: core.TransitionService['onEnter'];
        };

        transitionService.onCreate({}, (transition) => {
          const changes = transition.treeChanges();
          changes.visiting = changes.entering;
          // Only the service has a list for the event that makes a transition.
          assert.equal(transition.getHooks('onCreate'), undefined);
        });
        onVisit({}, callback);
        // Never runs: nothing sets the path.
        onVisit({ unset: () => true }, () => void seen.push('unset'));
        stateRegistry.register({ name: 'b' });

        try {
          await stateService.go('b');
          seen.push('went');
        } catch (error) {
          // SAFETY: go() rejects with a Rejection.
          seen.push(String((error as core.Rejection).detail));
        }
      };

      const fail = (): never => {
        throw new Error('failed');
      };

      const onResult: core.GetResultHandler = () => (result) => {
        seen.push(`result, a promise: ${result instanceof Promise}`);

        return Promise.resolve();
      };

      const onError: core.GetErrorHandler =
        () =>
        ({ detail }: core.Rejection) => {
          seen.push(`handled ${String(detail)}`);

          return Promise.resolve();
        };

      const abort = () => Promise.resolve(false);

      await go(() => false);
      await go(fail);
      await go(abort, onResult, onError);
      await go(abort, onResult, onError, true);
      await go(fail, onResult, onError);

      return seen;
    };

    const actual = await outcomes(compatRuntime);

    assert.deepEqual(actual, await outcomes(coreOracle));
    assert.deepEqual(actual, [
      'Hook aborted transition',
      'Error: failed',
      'result, a promise: false',
      'went',
      'result, a promise: true',
      'went',
      'handled Error: failed',
      'went',
    ]);
  });

  it('stay on one object, whose methods a plugin can replace', async () => {
    const calls = async (engine: CoreSpecEngine) => {
      const { stateRegistry, stateService, transitionService } = asCore(
        engine.create(true),
      );

      const api = transitionService._pluginapi;
      const { _getEvents, _defineEvent } = api;
      let runs = 0;

      api._getEvents = (phase) => {
        if (phase === RUN) runs++;

        return _getEvents(phase);
      };

      const mine: typeof _defineEvent = (name, ...rest) => {
        _defineEvent(`${name}2`, ...rest);
      };

      api._defineEvent = mine;

      transitionService._pluginapi._defineEvent(
        'onX',
        RUN,
        9,
        api._getPathTypes().to,
      );
      stateRegistry.register({ name: 'b' });
      await stateService.go('b');

      const same = transitionService._pluginapi === api;

      return {
        same,
        defined: 'onX2' in transitionService,
        // Defining an event leaves the replacement in place.
        kept: api._defineEvent === mine,
        runs,
      };
    };

    const actual = await calls(compatRuntime);

    assert.deepEqual(actual, await calls(coreOracle));
    assert.deepEqual(actual, {
      same: true,
      defined: true,
      kept: true,
      runs: 1,
    });
  });

  it('leave _getEvents() with no event for a null phase', () => {
    const counts = (engine: CoreSpecEngine) => {
      const { _pluginapi } = asCore(engine.create(true)).transitionService;

      // SAFETY: the types allow no null; untyped code can pass one.
      return [undefined, null as never, RUN].map(
        (phase) => _pluginapi._getEvents(phase).length,
      );
    };

    assert.deepEqual(counts(compatRuntime), counts(coreOracle));
    assert.deepEqual(counts(compatRuntime), [9, 0, 5]);
  });

  it('can be assigned whole', () => {
    const assigned = (engine: CoreSpecEngine) => {
      const { transitionService } = asCore(engine.create(true));
      const mine = { ...transitionService._pluginapi };
      Object.assign(transitionService, { _pluginapi: mine });

      return transitionService._pluginapi === mine;
    };

    assert.equal(assigned(coreOracle), true);
    assert.equal(assigned(compatRuntime), true);
  });

  it('change one router, and no other in the process', async () => {
    const plain = asCore(compatRuntime.create(true));
    const headless = asCore(new UIRouter());
    const before = eventsOf(plain);
    const sticky = asCore(compatRuntime.create(true));
    sticky.plugin(compatRuntime.StickyStatesPlugin);

    const later = asCore(compatRuntime.create(true));
    const exited: string[] = [];

    for (const router of [plain, headless, later]) {
      const { transitionService, stateRegistry, stateService } = router;
      const paths = transitionService._pluginapi._getPathTypes();

      assert.deepEqual(eventsOf(router), before);
      assert.equal('inactivating' in paths, false);
      assert.equal('onInactivate' in transitionService, false);

      transitionService.onExit({}, (transition, { name }) => {
        exited.push(name!);
        assert.equal('onInactivate' in transition, false);
        assert.equal('inactivating' in transition.treeChanges(), false);
      });

      for (const name of ['kept', 'next']) {
        stateRegistry.register({ name, sticky: true });
        await stateService.go(name);
      }
    }

    assert.deepEqual(exited, ['kept', 'kept', 'kept']);
    assert.deepEqual(
      eventsOf(sticky).filter((name) => !before.includes(name)),
      ['onInactivate', 'onReactivate'],
    );
  });
});

describe("differential: compat's plugin helpers", () => {
  it("give what core's give", () => {
    const results = (from: typeof core): string => {
      const list = [1, 2, 3];
      const defaults = { ...from.defaultTransOpts };
      // The plugin adds it wherever it is installed.
      delete defaults.exitSticky;

      const half = (message: string | (() => string)) =>
        from.assertMap((value: number) => value / 2, message);

      assert.throws(() => [0].map(half('none')), new Error('none'));
      assert.throws(() => [0].map(half(() => 'called')), new Error('called'));

      return JSON.stringify([
        [list, [1, 0], []].map((each) => from.tail(each) ?? 'none'),
        ['', 1, []].map((each) => [from.isString(each), from.isArray(each)]),
        [from.inArray(list, 1), [2, 4].map(from.inArray(list))],
        [[4, 5].map(from.pushTo(list)), from.pushTo(list, 6), [...list]],
        [[1, 9].map(from.removeFrom(list)), from.removeFrom(list, 2), list],
        [0, 1].filter(from.identity),
        [false, true, false].reduce(from.anyTrueR, false),
        [1, 2, 1].reduce(from.uniqR<number>, []),
        [0, 1].filter(from.not(from.identity)),
        from.extend({ a: 1 }, { b: 2 }),
        [2, 4].map(half('none')),
        { ...from.TransitionHookPhase, ...from.TransitionHookScope },
        defaults,
      ]);
    };

    assert.equal(results(compat), results(core));
  });

  it('UIRouterPluginBase takes a class, and gives it a dispose()', () => {
    class Plugin extends runtimeCompat.UIRouterPluginBase {
      name = 'mine';
    }

    const router = new UIRouter();

    assert.ok(
      router.plugin(Plugin) instanceof runtimeCompat.UIRouterPluginBase,
    );
    router.dispose();
  });
});
