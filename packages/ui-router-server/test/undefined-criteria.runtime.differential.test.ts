// A hook with a criterion set to undefined, on createHeadlessRouter's router: it ends as on core, which throws for it. test:published-runtime runs this file on the published floor.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import type { HookMatchCriteria, UIRouter } from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import { UIRouter as FloorRouter } from 'ui-router-runtime-floor';
import { memoryLocationPlugin as floorLocation } from 'ui-router-runtime-floor/location/memory';
import { urlRulesPlugin as floorUrlRules } from 'ui-router-runtime-floor/url-rules';

import { createHeadlessRouter as createOnCore } from '../src/headless.ts';
import { createHeadlessRouter } from '../src/headless-runtime.ts';
import { withRefusedCriteria } from '../src/undefined-criteria.ts';
import type { Case, Outcome } from './fixtures/undefined-criteria.ts';

const ERROR = "Cannot read properties of undefined (reading 'length')";

const { stdout, stderr, status } = spawnSync(
  process.execPath,
  [
    ...process.execArgv.filter((arg) => !arg.startsWith('--test')),
    fileURLToPath(new URL('fixtures/undefined-criteria.ts', import.meta.url)),
  ],
  { encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: undefined } },
);

assert.equal(status, 0, stderr);

// SAFETY: the fixture prints its cases, whose type it exports.
const cases = JSON.parse(stdout) as Case[];

const threw = ({ visits }: Outcome) =>
  visits.some((visit) => Object.values(visit).includes(ERROR));

const enteredNothing = ({ visits }: Outcome) =>
  visits.every(({ current }) => current === '');

const only = (hooks: string[], keys: string[]) =>
  cases.filter(({ hook, key }) => hooks.includes(hook) && keys.includes(key));

describe('a hook with a criterion set to undefined', () => {
  for (const { hook, key, when, core, runtime } of cases)
    if (hook !== 'onError')
      it(`ends as on core: ${hook}, ${key}, registered ${when}`, () => {
        assert.deepEqual(runtime, core);
      });

  it('enters nothing, from a hook that can stop the transition', () => {
    const stopping = ['onCreate', 'onBefore', 'onStart', 'onEnter', 'onFinish'];

    const denied = only(stopping, ['to', 'entering']).filter(
      ({ when }) => when !== 'later',
    );

    assert.equal(denied.length, 18);

    for (const { core, runtime } of denied) {
      assert.ok(enteredNothing(core));
      assert.ok(enteredNothing(runtime));
      assert.equal(runtime.ran, 0);
    }
  });

  it("throws core's error", () => {
    for (const { core, runtime } of only(
      ['onCreate', 'onBefore', 'onSuccess'],
      ['to'],
    )) {
      assert.ok(threw(core));
      assert.ok(threw(runtime));
    }
  });

  // Any onError criterion that throws: the transition has already failed.
  it('never runs from onError; core leaves onceSettled pending, and this entry rejects with what failed', () => {
    const failed = only(['onError'], ['to']);
    assert.equal(failed.length, 3);

    for (const { core, runtime } of failed) {
      const [inCore, inRuntime] = [core, runtime].map(({ visits }) =>
        visits.at(-1),
      );

      assert.deepEqual([core.ran, runtime.ran], [0, 0]);
      assert.deepEqual(inCore, {
        settled: 'pending',
        current: 'p.b',
        thrown: '',
        unhandled: ERROR,
      });
      assert.deepEqual(inRuntime, {
        settled: 'broken',
        current: 'p.b',
        thrown: '',
        unhandled: ERROR,
      });
    }
  });
});

// SAFETY: the specs read only members both routers have; the call itself is the same.
// oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core's router type and the runtime's share no declared type
const createOnRuntime = createHeadlessRouter as unknown as typeof createOnCore;

const deny = () => false;

type Loose = Pick<HookMatchCriteria, 'to' | 'entering' | 'exiting'>;

/** Registers on a router, and returns a change to make after the first visit. */
type Setup = (router: UIRouter) => (() => void) | undefined;

const LENGTH = `: ${ERROR}`;

const SPLIT = ": Cannot read properties of undefined (reading 'split')";

const SOME = ': criterion.some is not a function';

const registers =
  // oxlint-disable-next-line anti-slop/no-unknown-returns -- what a JS caller can write
  (criteria: () => unknown): Setup =>
    ({ transitionService }) => {
      // SAFETY: what a JS caller can write.
      transitionService.onBefore(criteria() as never, deny);

      return undefined;
    };

// Where /b, /home and /b again leave the router, and what each throws.
const readings = {
  'a key deleted later': {
    setup: ({ transitionService }) => {
      const criteria: Loose = { to: 'b', exiting: undefined };
      transitionService.onBefore(criteria, deny);

      return () => {
        delete criteria.exiting;
      };
    },
    ends: ['b', 'home', 'home'],
  },
  'a key given a value later': {
    setup: ({ transitionService }) => {
      const criteria: Loose = { to: undefined };
      transitionService.onBefore(criteria, deny);

      return () => {
        criteria.to = 'home';
      };
    },
    ends: [LENGTH, '', 'b'],
  },
  'a key unset later': {
    setup: ({ transitionService }) => {
      const criteria: Loose = { to: 'none' };
      transitionService.onBefore(criteria, deny);

      return () => {
        criteria.to = undefined;
      };
    },
    ends: ['b', `b${LENGTH}`, 'b'],
  },
  'a key its own criterion unsets': {
    setup: ({ transitionService }) => {
      const criteria: Loose = {
        to: () => {
          criteria.entering = undefined;

          return true;
        },
        entering: 'b',
      };

      transitionService.onBefore(criteria, deny);

      return undefined;
    },
    ends: [LENGTH, LENGTH, LENGTH],
  },
  "a key an earlier hook's criterion unsets": {
    setup: ({ transitionService }) => {
      const criteria: Loose = { to: 'b' };

      transitionService.onBefore(
        {
          to: () => {
            criteria.to = undefined;

            return false;
          },
        },
        deny,
        { priority: 1 },
      );

      transitionService.onBefore(criteria, deny);

      return undefined;
    },
    ends: [LENGTH, LENGTH, LENGTH],
  },
  'a getter that returns undefined': {
    setup: registers(() => ({
      get to() {
        return undefined;
      },
    })),
    ends: [LENGTH, LENGTH, LENGTH],
  },
  'a frozen object': {
    setup: registers(() => Object.freeze({ to: undefined })),
    ends: [LENGTH, LENGTH, LENGTH],
  },
  'a non-enumerable key set to undefined': {
    setup: registers(() =>
      Object.defineProperty({}, 'to', { value: undefined }),
    ),
    ends: ['', '', ''],
  },
  'a non-enumerable key that matches nothing': {
    setup: registers(() => Object.defineProperty({}, 'to', { value: 'none' })),
    ends: ['', '', ''],
  },
  'an array of one hole': {
    setup: registers(() => ({ to: new Array(1) })),
    ends: [SPLIT, SPLIT, SPLIT],
  },
  'an array with a hole first': {
    // oxlint-disable-next-line no-sparse-arrays -- the case
    setup: registers(() => ({ to: [, 'none'] })),
    ends: [SPLIT, SPLIT, SPLIT],
  },
  'an array with a hole after the match': {
    // oxlint-disable-next-line no-sparse-arrays -- the case
    setup: registers(() => ({ to: ['b', ,] })),
    ends: ['', SPLIT, ''],
  },
  'null criteria, then another hook registered and removed': {
    setup: ({ transitionService }) => {
      // SAFETY: what a JS caller can write.
      transitionService.onBefore(null as never, () => undefined);

      // SAFETY: registering returns the function that removes the hook.
      const off = transitionService.onBefore({}, deny) as () => void;
      off();

      return undefined;
    },
    ends: ['b', 'home', 'b'],
  },
} satisfies Record<string, { setup: Setup; ends: string[] }>;

const endsOf = async (create: typeof createOnCore, setup: Setup) => {
  const router = create([
    { name: 'home', url: '/home' },
    { name: 'b', url: '/b' },
  ]);

  const { urlService, globals } = router;
  let change = setup(router);
  const ends: string[] = [];

  for (const url of ['/b', '/home', '/b']) {
    let thrown = '';

    try {
      urlService.url(url);
      urlService.sync();
    } catch (error) {
      assert.ok(error instanceof TypeError);
      thrown = `: ${error.message}`;
    }

    // A visit runs on promises alone.
    await new Promise((resolve) => setImmediate(resolve));
    ends.push(`${globals.current.name ?? ''}${thrown}`);
    change?.();
    change = undefined;
  }

  return ends;
};

describe('the criteria a hook is matched by', () => {
  for (const [name, create] of [
    ['@uirouter/core', createOnCore],
    ['ui-router-runtime', createOnRuntime],
  ] as const) {
    for (const [criteria, { setup, ends }] of Object.entries(readings))
      it(`${criteria} (${name})`, async () => {
        assert.deepEqual(await endsOf(create, setup), ends);
      });

    it(`getHooks gives undefined for an event there is none of, on the service and on a transition (${name})`, () => {
      const { transitionService, urlService } = create([
        { name: 'b', url: '/b' },
      ]);

      const given: ReturnType<typeof transitionService.getHooks>[] = [];

      transitionService.onCreate({}, (transition) => {
        for (const source of [transitionService, transition])
          given.push(source.getHooks('onNothing'));
      });

      urlService.url('/b');
      urlService.sync();

      assert.deepEqual(given, [undefined, undefined]);
    });

    // Core reads a matching hook's criteria twice per event and the runtime once, so a getter that counts its reads can differ; this one keeps b out on both.
    it(`a getter that returns undefined every other time keeps b out (${name})`, async () => {
      for (const first of [0, 1]) {
        let reads = first;

        const ends = await endsOf(
          create,
          registers(() => ({
            get to() {
              return reads++ % 2 ? undefined : 'b';
            },
          })),
        );

        assert.ok(ends.every((end) => !end.startsWith('b')));
      }
    });

    it(`a criterion of another type: ${create === createOnCore ? 'matches nothing' : 'throws on 0.10.0, and on a later one throws or matches nothing'} (${name})`, async () => {
      const given: string[][] = [];

      for (const to of [0, {}, new Set(['b']), /b/])
        given.push(
          await endsOf(
            create,
            registers(() => ({ to })),
          ),
        );

      // test:published-runtime resolves the runtime to the 0.10.0 floor, which must throw; the workspace runtime gives one answer for every type.
      const throws =
        create !== createOnCore &&
        (Object.is(RuntimeRouter, FloorRouter) || given[0]?.[0] !== 'b');

      const ends = throws ? [SOME, SOME, SOME] : ['b', 'home', 'b'];
      assert.deepEqual(given, [ends, ends, ends, ends]);
    });
  }
});

// The workspace runtime turns null criteria into {} itself, so this names 0.10.0 in every lane.
describe('withRefusedCriteria on ui-router-runtime 0.10.0', () => {
  for (const criteria of [null, undefined])
    it(`runs a hook registered with ${String(criteria)} for every transition, as core does`, () => {
      const router = withRefusedCriteria(new FloorRouter());
      router.plugin(floorUrlRules);
      router.plugin(floorLocation);
      router.stateRegistry.register({ name: 'home', url: '/home' });
      router.stateRegistry.register({ name: 'b', url: '/b' });

      const onCore = createOnCore([
        { name: 'home', url: '/home' },
        { name: 'b', url: '/b' },
      ]);

      const ran: string[] = [];
      const coreRan: string[] = [];

      // SAFETY: what a JS caller can write.
      router.transitionService.onBefore(criteria as never, (transition) => {
        ran.push(transition.to().name ?? '');
      });

      // SAFETY: as above.
      onCore.transitionService.onBefore(criteria as never, (transition) => {
        coreRan.push(transition.to().name ?? '');
      });

      for (const { urlService } of [router, onCore])
        for (const url of ['/b', '/home']) {
          assert.ok(urlService);
          urlService.url(url);
          urlService.sync();
        }

      assert.deepEqual(ran, ['b', 'home']);
      assert.deepEqual(coreRan, ran);
    });
});
