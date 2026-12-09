import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { StateDeclaration } from '@uirouter/core';

import { delay, ENGINES, recordTrace } from './engines.ts';
import type {
  EngineRouter,
  RouterEngine,
  RouterSnapshot,
  TraceRecorder,
} from './engines.ts';

// The transition half of the #2636 oracle: hook order, rejections and url
// sync, recorded from @uirouter/core and replayed per engine.

interface Recorded {
  events: string[];
  snapshot: RouterSnapshot;
}

interface TransitionCase {
  label: string;
  states?: StateDeclaration[];
  /** Hook phases the recorder logs; default all eight. */
  hooks?: Parameters<typeof recordTrace>[2];
  run(router: EngineRouter, trace: TraceRecorder): Promise<void>;
  expected: Recorded;
}

const STATES: StateDeclaration[] = [
  { name: 'a', url: '/a' },
  { name: 'a.b', url: '/b' },
  { name: 'a.c', url: '/c' },
  { name: 'd', url: '/d/:id' },
];

const PHASES = {
  hooks: ['onBefore', 'onStart', 'onSuccess', 'onError'],
} as const;

const cases: TransitionCase[] = [
  {
    label: 'the success phases in order, with tree changes',
    async run({ stateService, transitionService }, trace) {
      await stateService.go('a.b');
      transitionService.onStart({}, (trans) => {
        const tree = {
          exiting: trans.exiting().map(({ name }) => name),
          retained: trans.retained().map(({ name }) => name),
          entering: trans.entering().map(({ name }) => name),
        };

        trace.log(`treeChanges ${JSON.stringify(tree)}`, trans);
      });
      await trace.outcome('go a.c', stateService.go('a.c'));
    },
    expected: {
      events: [
        '#1 onBefore (root)->a.b',
        '#1 onStart (root)->a.b',
        '#1 onRetain (root)',
        '#1 onEnter a',
        '#1 onEnter a.b',
        '#1 onFinish (root)->a.b',
        '#1 onSuccess (root)->a.b',
        '#2 onBefore a.b->a.c',
        '#2 onStart a.b->a.c',
        '#2 treeChanges {"exiting":["a.b"],"retained":["","a"],"entering":["a.c"]}',
        '#2 onExit a.b',
        '#2 onRetain (root)',
        '#2 onRetain a',
        '#2 onEnter a.c',
        '#2 onFinish a.b->a.c',
        '#2 onSuccess a.b->a.c',
        'go a.c resolved a.c',
      ],
      snapshot: { current: 'a.c', params: { '#': null }, url: '/a/c' },
    },
  },
  {
    label: 'a reload exits and re-enters the retained states',
    async run({ stateService }, trace) {
      await stateService.go('a.b');
      await trace.outcome(
        'reload',
        stateService.go('a.b', {}, { reload: true }),
      );
      await trace.outcome(
        'reload a',
        stateService.go('a.c', {}, { reload: 'a.c' }),
      );
    },
    expected: {
      events: [
        '#1 onBefore (root)->a.b',
        '#1 onStart (root)->a.b',
        '#1 onRetain (root)',
        '#1 onEnter a',
        '#1 onEnter a.b',
        '#1 onFinish (root)->a.b',
        '#1 onSuccess (root)->a.b',
        '#2 onBefore a.b->a.b',
        '#2 onStart a.b->a.b',
        '#2 onExit a.b',
        '#2 onExit a',
        '#2 onExit (root)',
        '#2 onEnter (root)',
        '#2 onEnter a',
        '#2 onEnter a.b',
        '#2 onFinish a.b->a.b',
        '#2 onSuccess a.b->a.b',
        'reload resolved a.b',
        '#3 onBefore a.b->a.c',
        '#3 onStart a.b->a.c',
        '#3 onExit a.b',
        '#3 onRetain (root)',
        '#3 onRetain a',
        '#3 onEnter a.c',
        '#3 onFinish a.b->a.c',
        '#3 onSuccess a.b->a.c',
        'reload a resolved a.c',
      ],
      snapshot: { current: 'a.c', params: { '#': null }, url: '/a/c' },
    },
  },
  {
    label: 'hook priority orders hooks within a phase',
    hooks: PHASES,
    async run({ stateService, transitionService }, trace) {
      transitionService.onStart({}, (trans) => trace.log('low', trans), {
        priority: -1,
      });
      transitionService.onStart({}, (trans) => trace.log('first', trans));
      transitionService.onStart({}, (trans) => trace.log('high', trans), {
        priority: 10,
      });
      transitionService.onStart({}, (trans) => trace.log('second', trans));
      transitionService.onEnter(
        { entering: 'a.b' },
        (trans) => trace.log('enter a.b', trans),
        { priority: 5 },
      );
      transitionService.onEnter(
        { entering: 'a' },
        (trans) => trace.log('enter a', trans),
        { priority: 1 },
      );
      await trace.outcome('go', stateService.go('a.b'));
    },
    expected: {
      events: [
        '#1 onBefore (root)->a.b',
        '#1 high',
        '#1 onStart (root)->a.b',
        '#1 first',
        '#1 second',
        '#1 low',
        '#1 enter a',
        '#1 enter a.b',
        '#1 onSuccess (root)->a.b',
        'go resolved a.b',
      ],
      snapshot: { current: 'a.b', params: { '#': null }, url: '/a/b' },
    },
  },
  {
    label: 'async hooks hold the transition until they settle',
    async run({ stateService, transitionService }, trace) {
      transitionService.onStart({}, async (trans) => {
        trace.log('async start', trans);
        await delay(5);
        trace.log('async done', trans);
      });
      transitionService.onEnter({ entering: 'a' }, () => {
        trace.log('sync enter a');

        return undefined;
      });
      await trace.outcome('go', stateService.go('a.b'));
    },
    expected: {
      events: [
        '#1 onBefore (root)->a.b',
        '#1 onStart (root)->a.b',
        '#1 async start',
        '#1 async done',
        '#1 onRetain (root)',
        '#1 onEnter a',
        'sync enter a',
        '#1 onEnter a.b',
        '#1 onFinish (root)->a.b',
        '#1 onSuccess (root)->a.b',
        'go resolved a.b',
      ],
      snapshot: { current: 'a.b', params: { '#': null }, url: '/a/b' },
    },
  },
  {
    label: 'a hook returning false aborts',
    async run({ stateService, transitionService }, trace) {
      await stateService.go('a.b');
      transitionService.onStart({ to: 'a.c' }, () => false);
      await trace.outcome('go a.c', stateService.go('a.c'));
      transitionService.onEnter({ entering: 'd' }, async () => {
        await delay();

        return false;
      });
      await trace.outcome('go d', stateService.go('d', { id: '1' }));
    },
    expected: {
      events: [
        '#1 onBefore (root)->a.b',
        '#1 onStart (root)->a.b',
        '#1 onRetain (root)',
        '#1 onEnter a',
        '#1 onEnter a.b',
        '#1 onFinish (root)->a.b',
        '#1 onSuccess (root)->a.b',
        '#2 onBefore a.b->a.c',
        '#2 onStart a.b->a.c',
        '#2 onError ABORTED "Hook aborted transition"',
        'go a.c rejected ABORTED "Hook aborted transition"',
        '#3 onBefore a.b->d',
        '#3 onStart a.b->d',
        '#3 onExit a.b',
        '#3 onExit a',
        '#3 onRetain (root)',
        '#3 onEnter d',
        '#3 onError ABORTED "Hook aborted transition"',
        'go d rejected ABORTED "Hook aborted transition"',
      ],
      snapshot: { current: 'a.b', params: { '#': null }, url: '/a/b' },
    },
  },
  {
    label: 'a hook returning a TargetState redirects',
    async run({ stateService, transitionService }, trace) {
      transitionService.onStart({ to: 'a.b' }, () =>
        stateService.target('d', { id: '7' }),
      );
      await trace.outcome('go a.b', stateService.go('a.b'));
    },
    expected: {
      events: [
        '#1 onBefore (root)->a.b',
        '#1 onStart (root)->a.b',
        '#1 onError REDIRECTED d {"id":"7"}',
        '#2 onBefore (root)->d',
        '#2 onStart (root)->d',
        '#2 onRetain (root)',
        '#2 onEnter d',
        '#2 onFinish (root)->d',
        '#2 onSuccess (root)->d',
        'go a.b resolved d',
      ],
      snapshot: { current: 'd', params: { '#': null, id: '7' }, url: '/d/7' },
    },
  },
  {
    label: 'static and function redirectTo',
    states: [
      ...STATES,
      { name: 'old', url: '/old', redirectTo: 'a.c' },
      {
        name: 'legacy',
        url: '/legacy/:id',
        redirectTo: (trans) => ({
          state: 'd',
          params: { id: trans.params<{ id: string }>().id },
        }),
      },
      {
        name: 'async',
        url: '/async',
        redirectTo: async () => {
          await delay();

          return 'a.b';
        },
      },
    ],
    async run({ stateService }, trace) {
      await trace.outcome('go old', stateService.go('old'));
      await trace.outcome('go legacy', stateService.go('legacy', { id: '3' }));
      await trace.outcome('go async', stateService.go('async'));
    },
    expected: {
      events: [
        '#1 onBefore (root)->old',
        '#1 onError REDIRECTED a.c {"#":null}',
        '#2 onBefore (root)->a.c',
        '#2 onStart (root)->a.c',
        '#2 onRetain (root)',
        '#2 onEnter a',
        '#2 onEnter a.c',
        '#2 onFinish (root)->a.c',
        '#2 onSuccess (root)->a.c',
        'go old resolved a.c',
        '#3 onBefore a.c->legacy',
        '#3 onError REDIRECTED d {"id":"3"}',
        '#4 onBefore a.c->d',
        '#4 onStart a.c->d',
        '#4 onExit a.c',
        '#4 onExit a',
        '#4 onRetain (root)',
        '#4 onEnter d',
        '#4 onFinish a.c->d',
        '#4 onSuccess a.c->d',
        'go legacy resolved d',
        '#5 onBefore d->async',
        '#5 onError REDIRECTED a.b {"#":null}',
        '#6 onBefore d->a.b',
        '#6 onStart d->a.b',
        '#6 onExit d',
        '#6 onRetain (root)',
        '#6 onEnter a',
        '#6 onEnter a.b',
        '#6 onFinish d->a.b',
        '#6 onSuccess d->a.b',
        'go async resolved a.b',
      ],
      snapshot: { current: 'a.b', params: { '#': null }, url: '/a/b' },
    },
  },
  {
    label: 'a concurrent go() supersedes the running transition',
    async run({ stateService, transitionService }, trace) {
      transitionService.onStart({ to: 'a.b' }, () => delay(5));
      const first = trace.outcome('go a.b', stateService.go('a.b'));
      await delay();
      const second = trace.outcome('go a.c', stateService.go('a.c'));
      await Promise.all([first, second]);
    },
    expected: {
      events: [
        '#1 onBefore (root)->a.b',
        '#1 onStart (root)->a.b',
        '#2 onBefore (root)->a.c',
        '#2 onStart (root)->a.c',
        '#2 onRetain (root)',
        '#2 onEnter a',
        '#2 onEnter a.c',
        '#2 onFinish (root)->a.c',
        '#2 onSuccess (root)->a.c',
        'go a.c resolved a.c',
        '#1 onError SUPERSEDED null',
        'defaultErrorHandler SUPERSEDED null',
        'go a.b rejected SUPERSEDED null',
      ],
      snapshot: { current: 'a.c', params: { '#': null }, url: '/a/c' },
    },
  },
  {
    label: 'the same state and params is ignored without reload',
    async run({ stateService }, trace) {
      await trace.outcome('go', stateService.go('d', { id: '1' }));
      await trace.outcome('again', stateService.go('d', { id: '1' }));
      await trace.outcome('new params', stateService.go('d', { id: '2' }));
      await trace.outcome(
        'reload',
        stateService.go('d', { id: '2' }, { reload: true }),
      );
    },
    expected: {
      events: [
        '#1 onBefore (root)->d',
        '#1 onStart (root)->d',
        '#1 onRetain (root)',
        '#1 onEnter d',
        '#1 onFinish (root)->d',
        '#1 onSuccess (root)->d',
        'go resolved d',
        '#2 onBefore d->d',
        '#2 onError IGNORED',
        'again resolved d',
        '#3 onBefore d->d',
        '#3 onStart d->d',
        '#3 onExit d',
        '#3 onRetain (root)',
        '#3 onEnter d',
        '#3 onFinish d->d',
        '#3 onSuccess d->d',
        'new params resolved d',
        '#4 onBefore d->d',
        '#4 onStart d->d',
        '#4 onExit d',
        '#4 onExit (root)',
        '#4 onEnter (root)',
        '#4 onEnter d',
        '#4 onFinish d->d',
        '#4 onSuccess d->d',
        'reload resolved d',
      ],
      snapshot: { current: 'd', params: { '#': null, id: '2' }, url: '/d/2' },
    },
  },
  {
    label: 'errors reach the defaultErrorHandler',
    async run({ stateService, transitionService }, trace) {
      transitionService.onEnter({ entering: 'a.c' }, () => {
        throw new Error('boom');
      });
      transitionService.onStart({ to: 'd' }, () =>
        Promise.reject(new Error('async boom')),
      );
      await trace.outcome('go a.c', stateService.go('a.c'));
      await trace.outcome('go d', stateService.go('d', { id: '1' }));
      await trace.outcome('go nope', stateService.go('nope'));
    },
    expected: {
      events: [
        '#1 onBefore (root)->a.c',
        '#1 onStart (root)->a.c',
        '#1 onRetain (root)',
        '#1 onEnter a',
        '#1 onEnter a.c',
        '#1 onError ERROR boom',
        'defaultErrorHandler ERROR boom',
        'go a.c rejected ERROR boom',
        '#2 onBefore (root)->d',
        '#2 onStart (root)->d',
        '#2 onError ERROR async boom',
        'defaultErrorHandler ERROR async boom',
        'go d rejected ERROR async boom',
        `go nope rejected INVALID "Could not resolve 'nope' from state ''"`,
      ],
      snapshot: { current: '', params: {}, url: '' },
    },
  },
  {
    label: 'url sync matches state urls',
    hooks: PHASES,
    async run({ urlService }, trace) {
      urlService.url('/d/5');
      urlService.sync();
      await trace.settle();
      urlService.url('/a/c');
      urlService.sync();
    },
    expected: {
      events: [
        '#1 onBefore (root)->d',
        '#1 onStart (root)->d',
        '#1 onSuccess (root)->d',
        '#2 onBefore d->a.c',
        '#2 onStart d->a.c',
        '#2 onSuccess d->a.c',
      ],
      snapshot: { current: 'a.c', params: { '#': null }, url: '/a/c' },
    },
  },
  {
    label: 'url rules: when() and otherwise() while listening',
    hooks: PHASES,
    async run({ urlService }, trace) {
      urlService.rules.when('/old', '/a/b');
      urlService.rules.when('/legacy/:id', '/d/:id');
      urlService.rules.otherwise('/a');
      urlService.listen();
      urlService.url('/old');
      await trace.settle();
      trace.log(`at ${urlService.url()}`);
      urlService.url('/legacy/9');
      await trace.settle();
      trace.log(`at ${urlService.url()}`);
      urlService.url('/missing');
      await trace.settle();
    },
    expected: {
      events: [
        '#1 onBefore (root)->a.b',
        '#1 onStart (root)->a.b',
        '#1 onSuccess (root)->a.b',
        'at /a/b',
        '#2 onBefore a.b->d',
        '#2 onStart a.b->d',
        '#2 onSuccess a.b->d',
        'at /d/9',
        '#3 onBefore d->a',
        '#3 onStart d->a',
        '#3 onSuccess d->a',
      ],
      snapshot: { current: 'a', params: { '#': null }, url: '/a' },
    },
  },
  {
    label: 'unmatched urls without otherwise() leave the state alone',
    hooks: PHASES,
    async run({ stateService, urlService }) {
      await stateService.go('a.b');
      urlService.url('/missing');
      urlService.sync();
    },
    expected: {
      events: [
        '#1 onBefore (root)->a.b',
        '#1 onStart (root)->a.b',
        '#1 onSuccess (root)->a.b',
      ],
      snapshot: { current: 'a.b', params: { '#': null }, url: '/missing' },
    },
  },
];

const scenario = async (
  engine: RouterEngine,
  { states = STATES, hooks, run }: TransitionCase,
): Promise<Recorded> => {
  const router = engine.create();

  for (const state of states) router.stateRegistry.register({ ...state });

  const trace = recordTrace(engine, router, hooks);
  await run(router, trace);
  await trace.settle();

  return { events: trace.events, snapshot: trace.snapshot() };
};

for (const engine of ENGINES) {
  describe(`differential: transitions on ${engine.name}`, () => {
    for (const testCase of cases) {
      it(testCase.label, async () => {
        assert.deepEqual(await scenario(engine, testCase), testCase.expected);
      });
    }
  });
}
