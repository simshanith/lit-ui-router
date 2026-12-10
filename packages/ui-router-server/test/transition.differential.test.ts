import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { delay, gate, recordTrace } from '@tools/router-oracle/engines';
import { ENGINES } from './runtime-engines.ts';
import type {
  Capability,
  EngineRouter,
  EngineState,
  RouterEngine,
  RouterSnapshot,
  TraceRecorder,
} from '@tools/router-oracle/engines';

// The transition half of the #2636 oracle: hook order, rejections and url
// sync, recorded from @uirouter/core and replayed per engine.

interface Recorded {
  events: string[];
  snapshot: RouterSnapshot;
}

interface TransitionCase {
  label: string;
  /** Beyond `stateTree` and `transitions`, which every case needs. */
  needs?: Capability[];
  states?: EngineState[];
  /** Hook phases the recorder logs; default all eight. */
  hooks?: Parameters<typeof recordTrace>[2];
  run(router: EngineRouter, trace: TraceRecorder): void | Promise<void>;
  expected: Recorded;
}

const STATES: EngineState[] = [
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
        '#2 onError ABORTED',
        'go a.c rejected ABORTED',
        '#3 onBefore a.b->d',
        '#3 onStart a.b->d',
        '#3 onExit a.b',
        '#3 onExit a',
        '#3 onRetain (root)',
        '#3 onEnter d',
        '#3 onError ABORTED',
        'go d rejected ABORTED',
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
          params: { id: trans.params().id },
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
        '#1 onError SUPERSEDED',
        'defaultErrorHandler SUPERSEDED',
        'go a.b rejected SUPERSEDED',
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
        'go nope rejected INVALID',
      ],
      snapshot: { current: '', params: {}, url: '' },
    },
  },
  {
    label: 'url sync matches state urls',
    needs: ['urlRules'],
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
    label: 'url rules: string when() and otherwise()',
    needs: ['urlRules'],
    hooks: PHASES,
    async run({ urlService }, trace) {
      urlService.rules.when('/old', '/a/b');
      urlService.rules.when('/legacy/:id', '/d/:id');
      urlService.rules.otherwise('/a');

      // A string rule rewrites the url; the next sync follows it.
      for (const url of ['/old', '/legacy/9', '/missing']) {
        urlService.url(url);
        urlService.sync();
        await trace.settle();
        trace.log(`at ${urlService.url()}`);
        urlService.sync();
        await trace.settle();
      }
    },
    expected: {
      events: [
        'at /a/b',
        '#1 onBefore (root)->a.b',
        '#1 onStart (root)->a.b',
        '#1 onSuccess (root)->a.b',
        'at /d/9',
        '#2 onBefore a.b->d',
        '#2 onStart a.b->d',
        '#2 onSuccess a.b->d',
        'at /a',
        '#3 onBefore d->a',
        '#3 onStart d->a',
        '#3 onSuccess d->a',
      ],
      snapshot: { current: 'a', params: { '#': null }, url: '/a' },
    },
  },
  {
    label: 'unmatched urls without otherwise() leave the state alone',
    needs: ['urlRules'],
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
  {
    label: 'hook criteria match by glob and by function',
    hooks: { hooks: [] },
    async run({ stateService, transitionService }, trace) {
      transitionService.onStart({ to: 'a.*' }, (trans) =>
        trace.log(`to a.* ${trans.to().name}`, trans),
      );
      transitionService.onStart({ to: 'a.**' }, (trans) =>
        trace.log(`to a.** ${trans.to().name}`, trans),
      );
      transitionService.onStart({ from: 'a.*', to: 'd' }, (trans) =>
        trace.log(`from a.* ${trans.from().name}`, trans),
      );
      transitionService.onEnter(
        { entering: (state) => state?.name?.startsWith('a') ?? false },
        (trans, state) => trace.log(`entering fn ${state.name}`, trans),
      );
      transitionService.onExit(
        { exiting: (state, trans) => trans?.to().name === 'd' && !!state },
        (trans, state) => trace.log(`exiting fn ${state.name}`, trans),
      );
      await trace.outcome('go a', stateService.go('a'));
      await trace.outcome('go a.b', stateService.go('a.b'));
      await trace.outcome('go d', stateService.go('d', { id: '1' }));
    },
    expected: {
      events: [
        '#1 to a.** a',
        '#1 entering fn a',
        'go a resolved a',
        '#2 to a.* a.b',
        '#2 to a.** a.b',
        '#2 entering fn a.b',
        'go a.b resolved a.b',
        '#3 from a.* a.b',
        '#3 exiting fn a.b',
        '#3 exiting fn a',
        'go d resolved d',
      ],
      snapshot: { current: 'd', params: { '#': null, id: '1' }, url: '/d/1' },
    },
  },
  {
    label: 'redirects record redirectedFrom(), originalTransition() and source',
    states: [...STATES, { name: 'old', url: '/old', redirectTo: 'a.c' }],
    needs: ['urlRules'],
    hooks: { hooks: [] },
    async run({ stateService, transitionService, urlService }, trace) {
      transitionService.onStart({}, (trans) => {
        const from = trans.redirectedFrom();
        const original = trans.originalTransition();

        trace.log(
          [
            `source ${trans.options().source}`,
            `redirectedFrom ${from ? trace.label(from) : null}`,
            `original ${trace.label(original)} ${original.options().source}`,
          ].join(', '),
          trans,
        );
      });
      transitionService.onStart({ to: 'a.b' }, () =>
        stateService.target('d', { id: '1' }),
      );
      await trace.outcome('go old', stateService.go('old'));
      await trace.outcome('go a.b', stateService.go('a.b'));
      urlService.url('/old');
      urlService.sync();
      await trace.settle();
    },
    expected: {
      events: [
        '#2 source redirect, redirectedFrom #1, original #1 unknown',
        'go old resolved a.c',
        '#3 source unknown, redirectedFrom null, original #3 unknown',
        '#4 source redirect, redirectedFrom #3, original #3 unknown',
        'go a.b resolved d',
        '#6 source redirect, redirectedFrom #5, original #5 url',
      ],
      snapshot: { current: 'a.c', params: { '#': null }, url: '/a/c' },
    },
  },
  {
    label: 'a superseded transition names the running one that replaced it',
    hooks: { hooks: ['onError'] },
    async run({ stateService, transitionService }, trace) {
      transitionService.onStart({ to: 'a.b' }, () => delay(5));
      transitionService.onEnter({ entering: 'a.c' }, () => delay(20));
      const first = trace.outcome('go a.b', stateService.go('a.b'));
      await delay();
      const second = trace.outcome('go a.c', stateService.go('a.c'));
      await Promise.all([first, second]);
    },
    expected: {
      events: [
        '#1 onError SUPERSEDED by #2',
        'defaultErrorHandler SUPERSEDED by #2',
        'go a.b rejected SUPERSEDED by #2',
        'go a.c resolved a.c',
      ],
      snapshot: { current: 'a.c', params: { '#': null }, url: '/a/c' },
    },
  },
  {
    label: 'settling waits out an async onBefore hook',
    needs: ['urlRules'],
    hooks: PHASES,
    run({ transitionService, urlService }) {
      transitionService.onBefore({}, () => delay(5));
      urlService.url('/a/b');
      urlService.sync();
    },
    expected: {
      events: [
        '#1 onBefore (root)->a.b',
        '#1 onStart (root)->a.b',
        '#1 onSuccess (root)->a.b',
      ],
      snapshot: { current: 'a.b', params: { '#': null }, url: '/a/b' },
    },
  },
  {
    label: 'onInvalid() redirects an unknown target',
    hooks: PHASES,
    async run({ stateService }, trace) {
      stateService.onInvalid((to) => {
        trace.log(`onInvalid ${to?.name()}`);

        return to?.name() === 'gone' ? stateService.target('a.b') : undefined;
      });
      await trace.outcome('go gone', stateService.go('gone'));
      await trace.outcome('go nope', stateService.go('nope'));
    },
    expected: {
      events: [
        'onInvalid gone',
        '#1 onBefore (root)->a.b',
        '#1 onStart (root)->a.b',
        '#1 onSuccess (root)->a.b',
        'go gone resolved a.b',
        'onInvalid nope',
        'go nope rejected INVALID',
      ],
      snapshot: { current: 'a.b', params: { '#': null }, url: '/a/b' },
    },
  },
  {
    label: 'urlService.match() reports the winning rule',
    needs: ['urlRules'],
    hooks: { hooks: [] },
    run({ urlService }, trace) {
      urlService.rules.when('/old', '/a/b');

      // A STATE match carries its params; other rule types are core's own.
      const describe = (path: string) => {
        const best = urlService.match({ path, search: {}, hash: '' });

        const found =
          best?.rule.type === 'STATE'
            ? `STATE ${JSON.stringify(best.match)}`
            : best && 'rule';

        trace.log(`match ${path} ${found ?? 'none'}`);
      };

      describe('/d/5');
      describe('/old');
      describe('/missing');
      urlService.rules.otherwise('/a');
      describe('/missing');
      urlService.url('/d/6');

      const { path } = urlService.parts();
      trace.log(
        `parts ${path} ${urlService.match(urlService.parts())?.rule.type}`,
      );
    },
    expected: {
      events: [
        'match /d/5 STATE {"id":"5"}',
        'match /old rule',
        'match /missing none',
        'match /missing rule',
        'parts /d/6 STATE',
      ],
      snapshot: { current: '', params: {}, url: '/d/6' },
    },
  },
  {
    label: 'url rules: function when() and otherwise()',
    needs: ['urlRules', 'urlRuleFunctions'],
    hooks: PHASES,
    async run({ urlService }, trace) {
      urlService.rules.when('/legacy/:id', (params) => ({
        state: 'd',
        params: { id: params.id },
      }));
      urlService.rules.otherwise(() => ({ state: 'a.c' }));

      for (const url of ['/legacy/4', '/missing']) {
        urlService.url(url);
        urlService.sync();
        await trace.settle();
        trace.log(`at ${urlService.url()}`);
      }
    },
    expected: {
      events: [
        '#1 onBefore (root)->d',
        '#1 onStart (root)->d',
        '#1 onSuccess (root)->d',
        'at /d/4',
        '#2 onBefore d->a.c',
        '#2 onStart d->a.c',
        '#2 onSuccess d->a.c',
        'at /a/c',
      ],
      snapshot: { current: 'a.c', params: { '#': null }, url: '/a/c' },
    },
  },
  {
    label: 'listen() syncs each url change',
    needs: ['urlRules', 'urlListen'],
    hooks: PHASES,
    async run({ urlService }, trace) {
      urlService.listen();
      urlService.url('/d/5');
      await trace.settle();
      urlService.url('/a/c');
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
      const needs: Capability[] = [
        'stateTree',
        'transitions',
        ...(testCase.needs ?? []),
      ];

      it(testCase.label, gate(engine, needs), async () => {
        assert.deepEqual(await scenario(engine, testCase), testCase.expected);
      });
    }
  });
}
