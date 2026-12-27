import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { lazyLoadPlugin } from '../src/lazy-load.ts';
import { memoryLocationPlugin } from '../src/memory-location.ts';
import { onInvalidPlugin } from '../src/on-invalid.ts';
import { resolvesPlugin } from '../src/resolves.ts';
import { UIRouter } from '../src/router.ts';
import type { StateDeclaration } from '../src/state-tree.ts';
import type { Transition } from '../src/transition.ts';
import { viewsPlugin } from '../src/views.ts';
import {
  caseTrace,
  oracle,
  runtime,
  runtimeUrlRulesFirst,
  settle,
  urlRulesOnFirstUse,
} from './engine-router.ts';
import type {
  CaseTrace,
  RouterEngine,
  RouterUnderTest,
} from './engine-router.ts';

// Future states and lazyLoad on @uirouter/core and the runtime (#2840). A
// `lazyLoadSpec:` title is the case of that name in core's test/lazyLoadSpec.ts.

type Install = (router: UIRouter) => void;

const lazyLoad: Install = (router) => {
  router.plugin(lazyLoadPlugin);
};

const resolves: Install = (router) => {
  router.plugin(resolvesPlugin);
};

const views: Install = (router) => {
  router.plugin(viewsPlugin);
};

/** The engine with the plugins installed on each router; the oracle has all three built in. */
const withPlugins = (
  engine: RouterEngine,
  name: string,
  ...installs: Install[]
): RouterEngine => ({
  ...engine,
  name,
  create(html5Mode) {
    const router = engine.create(html5Mode);

    for (const install of installs) install(router);

    return router;
  },
});

// Core's resolve hooks wait on a promise, so overlapping transitions interleave as core's only with resolvesPlugin.
const WITHOUT_RESOLVES = 'runtime (without resolves)';

const ENGINES: readonly RouterEngine[] = [
  withPlugins(runtime, WITHOUT_RESOLVES, lazyLoad),
  withPlugins(
    runtimeUrlRulesFirst,
    'runtime (url rules first)',
    lazyLoad,
    resolves,
  ),
  withPlugins(
    runtime,
    'runtime (lazy load, then views)',
    lazyLoad,
    resolves,
    views,
  ),
  withPlugins(
    runtime,
    'runtime (views, then lazy load)',
    views,
    resolves,
    lazyLoad,
  ),
  {
    ...runtime,
    name: 'runtime (url rules after states)',
    create(html5Mode) {
      const router = new UIRouter();
      router.plugin(memoryLocationPlugin, { html5Mode });
      router.plugin(onInvalidPlugin);
      router.plugin(resolvesPlugin);
      router.plugin(lazyLoadPlugin);
      urlRulesOnFirstUse(router);

      // SAFETY: the first read past the state registry installs url rules.
      return router as RouterUnderTest;
    },
  },
];

interface Context {
  readonly router: RouterUnderTest;
  readonly trace: CaseTrace;
  /** Registers each state in turn. */
  register(...states: StateDeclaration[]): void;
  /** Logs every registered name, root first. */
  names(label?: string): void;
  /** Sets the url and syncs, then waits for its transition. */
  visit(url: string): Promise<void>;
  /** A lazyLoad that logs each call and promises fresh copies of the states. */
  loads(
    label: string,
    ...states: StateDeclaration[]
  ): NonNullable<StateDeclaration['lazyLoad']>;
}

interface Case {
  readonly title: string;
  /** Skipped without resolvesPlugin: the case overlaps transitions. */
  readonly overlaps?: true;
  run(context: Context): Promise<void> | void;
}

const contextOf = (engine: RouterEngine): Context => {
  const router = engine.create(true);
  const trace = caseTrace(engine, router);

  return {
    router,
    trace,
    register(...states) {
      for (const state of states) router.stateRegistry.register(state);
    },
    names(label = 'names') {
      trace.log(
        label,
        router.stateRegistry.get().map(({ name }) => name),
      );
    },
    async visit(url) {
      router.urlService.url(url);
      router.urlService.sync();
      await settle();
      trace.where(`visit ${url}`);
    },
    loads: (label, ...states) => {
      return (transition, state) => {
        trace.log(`load ${label}`, transition.to().name, state.name);

        return Promise.resolve({ states: states.map((each) => ({ ...each })) });
      };
    },
  };
};

/** A promise the case settles itself. */
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error | string) => void;

  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });

  return { promise, resolve, reject };
};

const find = (router: RouterUnderTest, name: string, base?: string) =>
  router.stateRegistry.matcher.find(name, base)?.name;

const A = { name: 'A', url: '/a/:id', params: { id: 'default' } };

const AB = { name: 'A.B', url: '/b' };

const REGISTRY: readonly Case[] = [
  {
    title: 'lazyLoadSpec: should register future states',
    run({ register, names }) {
      register({ name: 'future.**' });
      names();
    },
  },
  {
    title:
      'lazyLoadSpec: should get future states by name, declaration and state object',
    run({ router, trace }) {
      const declaration = { name: 'future.**', url: '/future' };
      const { stateRegistry } = router;
      const state = stateRegistry.register(declaration);

      for (const each of ['future', 'future.**', declaration, state])
        trace.log(
          'get',
          stateRegistry.get(each) === declaration,
          stateRegistry.matcher.find(each) === state,
        );

      // should not change the url of future states
      trace.log('url', stateRegistry.get(state)?.url);
    },
  },
  {
    title:
      'lazyLoadSpec: should replace a future state when a normal state of the same name is registered',
    run({ router, register, names, trace }) {
      register({ name: 'future.**' }, { name: 'other' });
      names();
      register({ name: 'future', url: '/future' });
      names();
      trace.log('future', router.stateRegistry.get('future')?.name);
      trace.log('future.**', router.stateRegistry.get('future.**'));
    },
  },
  {
    title: 'lazyLoadSpec: should match descendants by name prefix only',
    run({ router, register, trace }) {
      register({ name: 'future.**' });

      for (const name of [
        'future',
        'future.lazystate',
        'future.foo.bar.baz',
        'future.**',
        'futurX',
        'futurX.lazystate',
        'futurX.**',
        'futur',
      ])
        trace.log(name, find(router, name));

      trace.log('is', router.stateService.is('future.child'));
      trace.log('includes', router.stateService.includes('future.child'));
    },
  },
  {
    title:
      'lazyLoadSpec: should match the future state for any urls that start with the url prefix',
    run({ router, register, trace }) {
      register({ name: 'future.**', url: '/future' });
      const { url } = router.stateRegistry.matcher.find('future')!;

      for (const path of [
        '/future',
        '/futurX',
        '/futurex',
        '/future/foo',
        '/future/asdflj/32oi/diufg',
        '/futur',
      ]) {
        trace.log(path, url!.exec(path));
        trace.log('rule', router.urlService.match({ path })?.rule.type);
      }

      trace.log('href', router.stateService.href('future'));
      trace.log('href child', router.stateService.href('future.child'));
    },
  },
  {
    title: 'matches a url with a query, an absolute url and declared params',
    run({ router, register, trace }) {
      register(
        { name: 'p', url: '/p' },
        { name: 'p.q.**', url: '/q?x' },
        { name: 'p.abs.**', url: '^/abs' },
        { name: 'params.**', url: '/n/:id', params: { id: '1', extra: 'e' } },
        { name: 'empty.**', url: '' },
        { name: 'none.**' },
      );

      for (const url of [
        ['/p/q', { x: '1' }],
        ['/p/q/deep', {}],
        ['/abs/deep/er', {}],
        ['/n/5', {}],
        ['/n/5/more', {}],
        ['/n/', {}],
      ] as const) {
        const result = router.urlService.match({
          path: url[0],
          search: url[1],
        });

        trace.log(url[0], result?.rule.state?.name, result?.match);
      }

      for (const name of ['p.q', 'p.abs', 'params', 'empty', 'none']) {
        const state = router.stateRegistry.matcher.find(name)!;
        trace.log(name, Object.keys(state.params), state.navigable?.name);
        trace.log('href', router.stateService.href(name, { id: '7' }));
      }
    },
  },
  {
    title: 'ranks a placeholder url below the static and param urls beside it',
    run({ router, register, trace }) {
      register(
        { name: 'about', url: '/about' },
        { name: 'a.**', url: '/a' },
        { name: 'item', url: '/a/:item' },
        { name: 'slash', url: '/a/fixed' },
        { name: 'deep.**', url: '/a/fixed/deep' },
      );

      for (const path of [
        '/about',
        '/a',
        '/a/x',
        '/a/fixed',
        '/a/fixed/deep',
        '/a/fixed/deep/er',
        '/a/x/y',
        '/abc',
      ])
        trace.log(path, router.urlService.match({ path })?.rule.state?.name);
    },
  },
  {
    title: 'finds a parent past the placeholder suffix, and rejects a second',
    run({ router, register, trace, names }) {
      const { stateRegistry } = router;
      register({ name: 'p' }, { name: 'c.**', parent: 'p' });
      trace.log(
        'parents',
        stateRegistry.matcher.find('c')?.parent?.name,
        stateRegistry.matcher.find('c.**')?.path.map(({ name }) => name),
      );
      trace.attempt('dotted', () => {
        register({ name: 'p.d.**', parent: 'p' });
      });
      register({ name: 'q.r.**' });
      names('orphan');
      register({ name: 'q' });
      names('adopted');
      trace.attempt('twice', () => {
        register({ name: 'c.**', parent: 'p' });
      });
    },
  },
  {
    title: "leaves a placeholder's children queued until the real state",
    run({ register, names }) {
      register({ name: 'A.**' }, { name: 'A.B.C' }, { name: 'A.B' });
      names('queued');
      register({ name: 'A' });
      names('loaded');
    },
  },
  {
    title: 'notifies of the replaced placeholder, then of the states',
    run({ router, register, trace }) {
      const { stateRegistry } = router;

      stateRegistry.onStatesChanged((event, states) => {
        trace.log(
          event,
          states.map(({ name }) => name),
          stateRegistry.get('A')?.name,
          stateRegistry.get().map(({ name }) => name),
        );
      });
      register(
        { name: 'A.**', url: '/a' },
        { name: 'child', parent: 'A.**' },
        { name: 'A.B' },
        { name: 'A', url: '/a' },
      );
    },
  },
  {
    title: 'keeps a placeholder registered after, or beside, the real state',
    run({ router, register, trace, names }) {
      register({ name: 'A' }, { name: 'A.**' }, { name: 'A.B' });
      names();

      for (const name of ['A', 'A.B', 'A.C', 'A.**'])
        trace.log(name, find(router, name));
      router.stateRegistry.deregister('A.**');
      trace.log('gone', find(router, 'A.C'));
    },
  },
  {
    title: 'resolves a relative name to a placeholder',
    run({ router, register, trace }) {
      register({ name: 'p' }, { name: 'p.a.**' }, { name: 'p.b' });

      trace.log('child', find(router, '.a.deep', 'p'));
      trace.log('sibling', find(router, '^.a.deep', 'p.b'));
      trace.log('base', find(router, '^.b', 'p.a.deep'));
    },
  },
  {
    title: "matches '**' and any other glob name",
    run({ router, register, trace }) {
      register({ name: '**', url: '/all' }, { name: 'x*' });

      for (const name of ['', 'any', 'any.deep', '**', 'x*'])
        trace.log(name, find(router, name));
      trace.log(
        '/all/x matches',
        router.urlService.match({ path: '/all/x' }) != null,
      );
    },
  },
  {
    title: 'finds the first of several matching placeholders',
    run({ router, register, trace }) {
      register({ name: 'A.**' }, { name: '**' });
      const { error } = console;
      console.error = () => undefined;

      try {
        trace.log('found', find(router, 'A.B'));
      } finally {
        console.error = error;
      }
    },
  },
];

const IMPERATIVE: readonly Case[] = [
  {
    title: 'lazyLoadSpec: should run the lazyLoad function',
    async run({ router, register, trace, loads }) {
      const { stateRegistry, stateService } = router;

      for (const [index, pick] of [
        (state: StateDeclaration) => state.name!,
        (state: StateDeclaration) => state,
        (state: StateDeclaration) => state.$$state!(),
        (state: StateDeclaration) => stateRegistry.get(state.name)!,
      ].entries()) {
        const state = { name: `s${index}`, url: `/s${index}` };
        const lazy = { ...state, lazyLoad: loads(state.name) };
        register(lazy);
        await stateService.lazyLoad(pick(lazy));
        trace.log('left', 'lazyLoad' in lazy);
      }
    },
  },
  {
    title: 'lazyLoadSpec: should throw if there is no lazyLoad function',
    run({ router, register, trace }) {
      register({ name: 'nolazyloadfn', url: '/nolazyloadfn' });
      trace.attempt('none', () => router.stateService.lazyLoad('nolazyloadfn'));
      trace.attempt('unknown', () => router.stateService.lazyLoad('unknown'));
    },
  },
  {
    title: 'lazyLoadSpec: should resolve to the lazyLoad result',
    async run({ router, register, trace }) {
      register({ name: 'll', lazyLoad: () => Promise.resolve({ states: [] }) });
      trace.log('result', await router.stateService.lazyLoad('ll'));
    },
  },
  {
    title:
      'lazyLoadSpec: should pass a transition and the state context to the lazyLoad function',
    async run({ router, register, trace }) {
      const { stateService } = router;
      const seen: [Transition, StateDeclaration][] = [];

      const lazyLoad = (transition: Transition, state: StateDeclaration) => {
        seen.push([transition, state]);

        return Promise.resolve({});
      };

      const [one, two] = ['one', 'two'].map((name) => ({ name, lazyLoad }));
      register({ name: 'home', params: { q: 'x' } }, one, two);
      await stateService.go('home', { q: 'y' });
      await stateService.lazyLoad('one');

      const own = router.transitionService.create(
        stateService.getCurrentPath(),
        stateService.target('two'),
      );

      await stateService.lazyLoad('two', own);

      const [[made, context], [given]] = seen;
      trace.log(
        'made',
        made.from().name,
        made.to().name,
        made.params(),
        context === one,
        given === own,
      );
      trace.where();
    },
  },
  {
    title: 'lazyLoadSpec: should not re-run the pending lazyLoad function',
    async run({ router, register, trace }) {
      let count = 0;

      register({
        name: 'll',
        lazyLoad: () => {
          count++;

          return new Promise((resolve) => setTimeout(() => resolve({}), 5));
        },
      });

      const { stateService } = router;
      const first = stateService.lazyLoad('ll');
      trace.log('same', first === stateService.lazyLoad('ll'));
      await first;
      trace.log('count', count);
      trace.attempt('again', () => stateService.lazyLoad('ll'));
    },
  },
  {
    title:
      'lazyLoadSpec: should allow lazyLoad retry after a failed lazyload attempt',
    async run({ router, register, trace }) {
      let count = 0;

      const lazyLoad = (): Promise<never> => {
        count++;

        return Promise.reject(new Error('doh'));
      };

      const state = { name: 'll', lazyLoad };
      register(state);
      const pending = () => '_promise' in lazyLoad;

      for (const label of ['first', 'second']) {
        const loading = router.stateService.lazyLoad('ll');
        trace.log('pending', pending());
        await trace.outcome(label, loading);
        trace.log('settled', pending(), state.lazyLoad === lazyLoad, count);
      }
    },
  },
  {
    title: 'throws what a lazyLoad function throws',
    async run({ router, register, trace }) {
      register({
        name: 'll',
        lazyLoad: () => {
          throw new Error('sync');
        },
      });
      trace.attempt('lazyLoad', () => router.stateService.lazyLoad('ll'));
      await trace.outcome('go', router.stateService.go('ll'));
      trace.where();
    },
  },
  {
    title: 'binds lazyLoad to its service',
    async run({ router, register, trace, loads, names }) {
      register({ name: 'A.**', lazyLoad: loads('A', A) });
      const { lazyLoad } = router.stateService;
      await lazyLoad('A.any.child');
      names();
      trace.where();
    },
  },
];

const TRANSITIONS: readonly Case[] = [
  {
    title: 'lazyLoadSpec: should deregister the placeholder (future state)',
    async run({ router, register, trace, loads, names }) {
      register({ name: 'A.**', url: '/a', lazyLoad: loads('A', A) });
      names();
      await trace.outcome('go', router.stateService.go('A'));
      names();
      trace.log('lazyLoad', 'lazyLoad' in router.stateService.get('A')!);
      trace.where();
    },
  },
  {
    title: 'lazyLoadSpec: should retry the original $state.go()',
    async run({ router, register, trace, loads }) {
      register({ name: 'A.**', url: '/a', lazyLoad: loads('A', A) });
      await trace.outcome('go', router.stateService.go('A', { id: 'abc' }));
      trace.where();
    },
  },
  {
    title:
      'lazyLoadSpec: triggered by a URL sync should re-parse the URL to activate the lazy loaded state',
    async run({ register, loads, visit }) {
      register({ name: 'A.**', url: '/a', lazyLoad: loads('A', A) });
      await visit('/a/def');
      await visit('/a/ghi');
    },
  },
  {
    title:
      'lazyLoadSpec: should allow transitions to non-loaded child states, and re-parse the URL to activate the final state',
    async run({ router, register, trace, loads, names, visit }) {
      register(
        { name: 'A.**', url: '/a', lazyLoad: loads('A', A, AB) },
        {
          name: 'Z.**',
          url: '/z',
          lazyLoad: loads(
            'Z',
            { name: 'Z.B', url: '/b' },
            { name: 'Z', url: '/z/:id' },
          ),
        },
      );
      await trace.outcome('go', router.stateService.go('A.B', { id: 'abc' }));
      names();
      trace.where();
      await visit('/z/def/b');
      names();
    },
  },
  ...[
    ['B', 'B.A', 'B.A.C'],
    ['B.A', 'B', 'B.A.C'],
    ['B.A.C', 'B.A', 'B'],
  ].map((order, index) => ({
    title: `lazyLoadSpec: should not care about the order of lazy loaded states (${index + 1})`,
    async run({ router, register, trace, loads, names }: Context) {
      const states = order.map((name) => ({ name, url: `/${name.at(-1)}` }));
      register({ name: 'B.**', url: '/B', lazyLoad: loads('B', ...states) });
      await trace.outcome('go', router.stateService.go('B.A'));
      names();
      trace.where();
    },
  })),
  {
    title: 'lazyLoadSpec: should not invoke lazyLoad twice',
    overlaps: true,
    async run({ router, register, trace }) {
      let count = 0;

      register({
        name: 'A.**',
        url: '/a',
        lazyLoad: () => {
          count++;

          return new Promise((resolve) =>
            setTimeout(() => resolve({ states: [A, AB] }), 5),
          );
        },
      });

      const { stateService } = router;
      await Promise.all([
        trace.outcome('first', stateService.go('A')),
        trace.outcome('second', stateService.go('A')),
        trace.outcome('child', stateService.go('A.B')),
      ]);
      trace.log('count', count);
      trace.where();
    },
  },
  {
    title:
      'lazyLoadSpec: that return a rejected promise should not remove the placeholder, and should allow lazy loading to be retried',
    async run({ router, register, trace, names }) {
      let count = 0;

      register({
        name: 'A.**',
        url: '/a',
        lazyLoad: () =>
          count++ < 2
            ? // oxlint-disable-next-line typescript/prefer-promise-reject-errors -- the upstream case rejects with a string
              Promise.reject('nope')
            : Promise.resolve({ states: [A] }),
      });

      for (const label of ['first', 'second', 'third']) {
        await trace.outcome(label, router.stateService.go('A'));
        trace.log('count', count);
        names();
      }

      trace.where();
    },
  },
  {
    title: 'lazyLoadSpec: should load and activate a nested future state',
    async run({ router, register, trace, loads, names, visit }) {
      const nested = (prefix: string): StateDeclaration => ({
        name: `${prefix}.**`,
        url: `/${prefix}`,
        lazyLoad: loads(
          prefix,
          { name: prefix, url: `/${prefix}/:aid` },
          {
            name: `${prefix}.B.**`,
            url: '/b',
            lazyLoad: loads(`${prefix}.B`, {
              name: `${prefix}.B`,
              url: '/b/:bid',
            }),
          },
        ),
      });

      register(nested('A'), nested('U'));
      const { stateService, transitionService } = router;

      // should load and activate a nested future state by url sync: its redirect chain
      transitionService.onSuccess({}, (success) => {
        for (
          let trans: Transition | null = success;
          trans;
          trans = trans.redirectedFrom()
        )
          trace.log(
            'chain',
            trans.targetState().$state()?.name,
            trans.options().source,
            trans.options().location,
          );
      });
      await trace.outcome(
        'go',
        stateService.go('A.B', { aid: 'aid', bid: 'bid' }),
      );
      trace.where();
      names();
      await visit('/U/aid/b/bid');
    },
  },
  {
    title: 'runs lazyLoad on a plain state once, before it is entered',
    async run({ router, register, trace, loads }) {
      const hook =
        (label: string) => (_: Transition, state: StateDeclaration) =>
          trace.log(label, state.name);

      register(
        {
          name: 'p',
          url: '/p',
          lazyLoad: loads('p'),
          onEnter: hook('enter'),
          onExit: hook('exit'),
        },
        { name: 'p.c', lazyLoad: loads('p.c'), onEnter: hook('enter') },
        { name: 'home', redirectTo: 'p.c' },
      );

      const { stateService } = router;

      for (const name of ['p.c', 'home', 'p', 'p.c']) {
        await trace.outcome(name, stateService.go(name));
        trace.where();
      }

      await trace.outcome('reload', stateService.reload());
    },
  },
  {
    title: "ignores a retained state's lazyLoad",
    async run({ router, register, trace, loads }) {
      const p: StateDeclaration = { name: 'p' };
      register(p, { name: 'p.c' });
      await router.stateService.go('p');
      p.lazyLoad = loads('late');
      await trace.outcome('retained', router.stateService.go('p.c'));
      await trace.outcome(
        'reloaded',
        router.stateService.go('p', {}, { reload: true }),
      );
    },
  },
  {
    title: 'accepts any result, and registers only an array of states',
    async run({ router, register, trace, names }) {
      const results: unknown[] = [undefined, null, 5, { states: 'no' }];

      for (const [index, result] of results.entries()) {
        const name = `s${index}`;

        // SAFETY: a result core's type rules out and its hook ignores.
        const lazyLoad = (() => result) as NonNullable<
          StateDeclaration['lazyLoad']
        >;

        register({ name, lazyLoad });
        await trace.outcome(name, router.stateService.go(name));
      }

      names();
    },
  },
  {
    title: 'fails a load whose states cannot register',
    async run({ router, register, trace, loads, names }) {
      register(
        { name: 'taken' },
        {
          name: 'A.**',
          lazyLoad: loads('A', { name: 'new' }, { name: 'taken' }, A),
        },
      );
      await trace.outcome('go', router.stateService.go('A'));
      names();
      await trace.outcome('again', router.stateService.go('A'));
      names();
    },
  },
  {
    title: 'rejects a target the load left undefined',
    async run({ router, register, trace, loads, names }) {
      register({ name: 'A.**', url: '/a', lazyLoad: loads('A', A) });
      await trace.outcome('go', router.stateService.go('A.missing'));
      names();
      trace.where();
      await trace.outcome('go again', router.stateService.go('A.missing'));
    },
  },
  {
    title: 'enters a placeholder whose load registers nothing under its name',
    async run({ router, register, trace, loads, names, visit }) {
      register({
        name: 'A.**',
        url: '/a',
        lazyLoad: loads('A', { name: 'other', url: '/other' }),
      });
      await trace.outcome('go', router.stateService.go('A'));
      names();
      trace.where();
      await visit('/a/deep');
    },
  },
  {
    title: 'enters a placeholder with nothing to load',
    async run({ router, register, trace, visit }) {
      register({ name: 'A.**', url: '/a' });
      await trace.outcome('go', router.stateService.go('A.x.y'));
      trace.where();
      await visit('/a/deep/er');
      trace.log('is', router.stateService.is('A'));
      trace.log('includes', router.stateService.includes('A.x'));
    },
  },
  {
    title: 'targets a placeholder by declaration and state object',
    async run({ router, register, trace, loads }) {
      const future = { name: 'A.**', url: '/a', lazyLoad: loads('A', A) };
      const other = { name: 'B.**', url: '/b', lazyLoad: loads('B', A) };
      register(future, other);
      const { stateService, stateRegistry } = router;
      await trace.outcome('declaration', stateService.go(future));
      await trace.outcome(
        'state object',
        stateService.go(stateRegistry.matcher.find('B')!),
      );
      trace.where();
    },
  },
  {
    title: 'resolves a relative target again after the load',
    async run({ router, register, trace, loads }) {
      register(
        { name: 'p', url: '/p', params: { keep: 'k' } },
        {
          name: 'p.a.**',
          url: '/a',
          lazyLoad: loads(
            'p.a',
            { name: 'p.a', url: '/a' },
            { name: 'p.a.b', url: '/b' },
          ),
        },
      );
      const { stateService } = router;
      await stateService.go('p', { keep: 'kept' });
      await trace.outcome('go', stateService.go('.a.b'));
      trace.where();
    },
  },
  {
    title: 'keeps the options of the retried transition',
    async run({ router, register, trace, loads }) {
      register(
        { name: 'home', url: '/home' },
        { name: 'A.**', url: '/a', lazyLoad: loads('A', A) },
      );
      const { stateService, transitionService } = router;
      await stateService.go('home');
      transitionService.onSuccess({ to: 'A' }, (trans) => {
        const { custom, location, source } = trans.options();
        trace.log('options', custom, location, source);
      });
      await stateService.go('A', { id: '1' }, { custom: 7, location: false });
      trace.where();
    },
  },
  {
    title: 'loads before same-priority onBefore hooks and the invalid check',
    async run({ router, register, trace, loads }) {
      const { stateService, transitionService } = router;

      for (const [label, priority] of [
        ['early', 1],
        ['same', 0],
        ['late', -1],
      ] as const)
        transitionService.onBefore(
          {},
          (trans) => trace.log(label, trans.to().name),
          { priority },
        );

      register(
        {
          name: 'typed',
          abstract: true,
          lazyLoad: loads('typed'),
        },
        { name: 'A.**', lazyLoad: loads('A', A) },
      );
      await trace.outcome('abstract', stateService.go('typed'));
      await trace.outcome('A', stateService.go('A'));
    },
  },
  {
    title: 'goes to the loaded state even after a newer transition finished',
    async run({ router, register, trace, names }) {
      const loading = deferred<{ states: StateDeclaration[] }>();
      register(
        { name: 'home', url: '/home' },
        { name: 'A.**', url: '/a', lazyLoad: () => loading.promise },
      );
      const { stateService } = router;
      const first = trace.outcome('A', stateService.go('A'));
      await trace.outcome('home', stateService.go('home'));
      trace.where();
      loading.resolve({ states: [A] });
      await first;
      names();
      trace.where();
    },
  },
  {
    title: 'aborts while loading',
    async run({ router, register, trace, names }) {
      const loading = deferred<{ states: StateDeclaration[] }>();
      register({ name: 'A.**', url: '/a', lazyLoad: () => loading.promise });
      const going = router.stateService.go('A');
      going.transition!.abort();
      loading.resolve({ states: [A] });
      await trace.outcome('A', going);
      names();
      trace.where();
    },
  },
  {
    title: 'removes the hook by its name',
    async run({ router, register, trace, loads }) {
      router.transitionService._deregisterHookFns.lazyLoad();
      register({ name: 'A.**', url: '/a', lazyLoad: loads('A', A) });
      await trace.outcome('A', router.stateService.go('A'));
      trace.where();
    },
  },
];

const URLS: readonly Case[] = [
  {
    title: 'sends a url that 404s after its load to otherwise',
    async run({ router, register, loads, names, visit }) {
      router.urlService.rules.otherwise('/404');
      register(
        { name: 'notFound', url: '/404' },
        { name: 'A.**', url: '/a', lazyLoad: loads('A', { ...A, url: '/a' }) },
      );
      await visit('/a/nothing/here');
      names();
      await visit('/a');
      await visit('/a/nothing');
    },
  },
  {
    title: 'runs an otherwise that gives a target, keeping the url',
    overlaps: true,
    async run({ router, register, trace, loads, visit }) {
      router.urlService.rules.otherwise((_match, url) => {
        trace.log('otherwise', url.path);

        return {
          state: 'notFound',
          params: { path: url.path },
          options: { location: false },
        };
      });
      register(
        { name: 'notFound', params: { path: '' } },
        { name: 'A.**', url: '/a', lazyLoad: loads('A', { ...A, url: '/a' }) },
      );
      await visit('/a/nothing');
    },
  },
  {
    title: 'settles a url that no rule matches after its load',
    async run({ router, register, trace, loads, names, visit }) {
      register(
        { name: 'home', url: '/home' },
        { name: 'A.**', url: '/a', lazyLoad: loads('A', { ...A, url: '/a' }) },
      );
      await visit('/home');
      router.transitionService.onSuccess({}, (trans) =>
        trace.log('success', trans.to().name),
      );
      await visit('/a/nothing');
      names();
      await visit('/a');
    },
  },
  {
    title: 'redirects to a url a when rule, or another state, matches by now',
    async run({ router, register, loads, visit }) {
      const { rules } = router.urlService;
      register(
        { name: 'home', url: '/home' },
        {
          name: 'A.**',
          url: '/a',
          lazyLoad: (transition, state) => {
            rules.when('/a/old', '/home');

            return loads(
              'A',
              { ...A, url: '/a' },
              { name: 'x', url: '/a/x' },
            )(transition, state);
          },
        },
        {
          name: 'B.**',
          url: '/b',
          lazyLoad: loads('B', { name: 'y', url: '/b/y' }),
        },
      );
      await visit('/a/old');
      await visit('/a/x');
      await visit('/b/y');
    },
  },
  {
    title: 'loads once for urls that change while it loads',
    async run({ router, register, trace, names }) {
      const loading = deferred<{ states: StateDeclaration[] }>();
      let count = 0;

      register({
        name: 'A.**',
        url: '/a',
        lazyLoad: () => {
          count++;

          return loading.promise;
        },
      });
      const { urlService } = router;
      urlService.listen();

      for (const url of ['/a/1', '/a/2', '/a/3/b']) urlService.url(url);
      await settle();
      loading.resolve({ states: [A, AB] });
      await settle();
      trace.log('count', count);
      names();
      trace.where();
    },
  },
  {
    title: 'follows a failed url load with a retry',
    async run({ register, trace, visit }) {
      let count = 0;

      register(
        { name: 'home', url: '/home' },
        {
          name: 'A.**',
          url: '/a',
          lazyLoad: () =>
            count++
              ? Promise.resolve({ states: [A] })
              : Promise.reject(new Error('offline')),
        },
      );
      await visit('/home');
      await visit('/a/1');
      await visit('/home');
      await visit('/a/1');
      trace.log('count', count);
    },
  },
];

const linesOf = async (engine: RouterEngine, { run }: Case) => {
  const context = contextOf(engine);
  await run(context);
  // Late failures belong to the trace too.
  await settle();
  context.router.dispose();

  return context.trace.lines;
};

for (const engine of ENGINES)
  describe(`future states and lazyLoad: ${engine.name}`, () => {
    for (const [group, cases] of Object.entries({
      registry: REGISTRY,
      'StateService.lazyLoad': IMPERATIVE,
      transitions: TRANSITIONS,
      urls: URLS,
    }))
      describe(group, () => {
        for (const each of cases)
          it(
            each.title,
            {
              skip: Boolean(each.overlaps) && engine.name === WITHOUT_RESOLVES,
            },
            async () => {
              const expected = await linesOf(oracle, each);

              assert.ok(expected.length > 0, 'the case logs something');
              assert.deepEqual(await linesOf(engine, each), expected);
            },
          );
      });
  });
