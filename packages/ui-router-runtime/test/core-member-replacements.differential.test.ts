import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';

import type {
  Transition as CoreTransition,
  UIRouter as CoreRouter,
} from '@uirouter/core';

import { coreRouter } from '@tools/router-oracle/core-router';

import {
  Glob,
  StateObject,
  stateParameter,
  stateParameters,
  Transition,
  UIRouter,
} from '../src/index.ts';
import type { RawParams, StateDeclaration } from '../src/index.ts';
import { requireUrlService } from '../src/installed.ts';
import { memoryLocationPlugin } from '../src/location-memory.ts';
import { urlRulesPlugin } from '../src/url-rules.ts';

import { isDynamic, paramsChanged } from './core-member-replacements.ts';

/* oxlint-disable typescript/no-deprecated, anti-slop/no-chained-type-assertions -- core's deprecated members are what the README replaces, and the two routers share no declared type */

// What the README's "What replaces each core member" says to write without ./compat, against core's own members.

const states = (): StateDeclaration[] => [
  {
    name: 'list',
    url: '/list/:id?tab&q',
    params: { tab: { dynamic: true }, day: { value: null, dynamic: true } },
  },
  { name: 'list.item', url: '/item/:item', params: { note: null } },
  { name: 'list.item.edit' },
  { name: 'other', url: '/other?q', params: { note: null } },
  { name: 'child', parent: 'other', url: '/child' },
  { name: 'moved', redirectTo: { state: 'list', params: { id: '9' } } },
  { name: 'hooked' },
  { name: 'started' },
  { name: 'abstract', abstract: true },
];

const runtimeRouter = () => {
  const router = new UIRouter();
  router.plugin(memoryLocationPlugin, { html5Mode: true });
  router.plugin(urlRulesPlugin);

  return router;
};

type Go = [name: string, params?: object, options?: object];

const STEPS: readonly Go[] = [
  ['list', { id: '1' }],
  ['list', { id: '1' }], // ignored
  ['list', { tab: 'x' }], // dynamic only
  ['list', { tab: 'x', day: new Date(2026, 1, 3) }],
  ['list', { '#': 'top' }], // the root's own dynamic param
  ['list', { tab: 'y', q: 'z' }], // dynamic and not
  ['list', { id: '2' }],
  ['list', { tab: 'w' }, { reload: true }],
  ['list.item', { item: '1', note: { deep: [1] } }],
  ['list.item', { note: { deep: [1] } }], // equal, not identical
  ['list.item.edit', { tab: 'v' }], // enters, with a dynamic change above
  ['list.item.edit', { tab: 'u' }, { reload: 'list.item' }],
  ['list.item.edit', { tab: 't' }, { reload: 'other' }], // reloads a state outside the path
  ['list.item.edit', {}, { reload: 'other' }],
  ['list', { tab: 't' }, { inherit: false }],
  ['nowhere'],
  ['abstract'],
  ['other', { q: 'a' }], // `q` and `note` on both sides
  ['child', { note: 'n' }],
  ['moved'],
  ['hooked'],
  ['started'],
  ['list', { id: '7', tab: 'end' }],
];

const CRITERIA = ['list', 'list.*', 'list.**', '*', '**', 'other', 'no'];

/** What each hook of each transition reads, in order. */
const trace = async <T extends Transition | CoreTransition, R>(
  router: UIRouter | CoreRouter,
  read: (transition: T, previous: T | undefined) => R,
) => {
  const seen: { event: string; to: string | undefined; value: R }[] = [];
  let previous: T | undefined;

  // SAFETY: core's router has every member used here.
  const { stateRegistry, transitionService, stateService } =
    router as unknown as UIRouter;

  stateService.defaultErrorHandler(() => undefined);

  for (const state of states()) stateRegistry.register(state);

  transitionService.onBefore({ to: 'hooked' }, ({ router: { stateService } }) =>
    stateService.target('moved'),
  );
  transitionService.onStart({ to: 'started' }, ({ router: { stateService } }) =>
    stateService.target('list', { id: '2', tab: 'redirected' }),
  );

  for (const event of [
    'onCreate',
    'onBefore',
    'onStart',
    'onSuccess',
    'onError',
  ] as const)
    transitionService[event](
      {},
      (transition) => {
        // SAFETY: the router's own transition.
        const own = transition as unknown as T;
        seen.push({
          event,
          to: transition.to().name,
          value: read(own, previous),
        });
        previous = own;
      },
      { priority: 10 },
    );

  for (const step of STEPS)
    await stateService.go(...step).catch(() => undefined);

  return seen;
};

/** Runs every step on both routers and asserts each read is equal. */
const same = async <R>(
  core: (transition: CoreTransition, previous?: CoreTransition) => R,
  replacement: (transition: Transition, previous?: Transition) => R,
) => {
  const expected = await trace(coreRouter(), core);
  assert.deepEqual(await trace(runtimeRouter(), replacement), expected);

  return expected.map(({ value }) => value);
};

const names = (list: readonly { name?: string }[]) =>
  list.map(({ name }) => name);

describe('what replaces each core member without ./compat', () => {
  it('runs without compat', () => {
    assert.equal('dynamic' in Transition.prototype, false);
    assert.equal('fqn' in StateObject.prototype, false);
  });

  it('is the code the README shows', async () => {
    const read = (path: string) =>
      readFile(new URL(path, import.meta.url), 'utf8');

    const source = await read('./core-member-replacements.ts');

    assert.ok(
      (await read('../README.md')).includes(
        source.replace('../src/index.ts', 'ui-router-runtime'),
      ),
    );
  });

  it('dynamic()', async () => {
    const seen = await same((core) => core.dynamic(), isDynamic);
    assert.ok(seen.includes(true) && seen.includes(false));
  });

  it('dynamic(), by its paths alone, once started', async () => {
    const differs: string[] = [];

    await trace(coreRouter(), (core: CoreTransition) => {
      const { entering, exiting } = core.treeChanges();
      const { reload } = core.options();
      const started = core.router.globals.lastStartedTransitionId >= core.$id;

      if ((entering.length + exiting.length === 0) !== core.dynamic())
        differs.push(
          `${started ? 'started' : 'created'} ${reload === 'other' ? 'other' : 'false'}`,
        );
    });

    assert.deepEqual([...new Set(differs)].sort(), [
      'created false',
      'created other',
      'started other',
    ]);
  });

  it('paramsChanged()', async () => {
    const seen = await same((core) => core.paramsChanged(), paramsChanged);
    assert.ok(seen.some((each) => Object.keys(each).length > 1));

    // Key order too.
    await same(
      (core) => Object.keys(core.paramsChanged()),
      (transition) => Object.keys(paramsChanged(transition)),
    );
  });

  it('entering(), exiting() and retained()', async () => {
    const seen = await same(
      (core) =>
        [core.entering(), core.exiting(), core.retained()].map((list) =>
          names(list),
        ),
      (transition) =>
        [
          transition.treeChanges('entering').map(({ state }) => state.self),
          transition
            .treeChanges('exiting')
            .map(({ state }) => state.self)
            .reverse(),
          transition.treeChanges('retained').map(({ state }) => state.self),
        ].map((list) => names(list)),
    );

    assert.ok(
      seen.some((each) => each[1].join() === 'list.item.edit,list.item'),
    );
  });

  it('originalTransition()', async () => {
    const first = (transition: Transition): Transition => {
      const from = transition.redirectedFrom();

      return from ? first(from) : transition;
    };

    const seen = await same(
      (core) => core.originalTransition().to().name,
      (transition) => first(transition).to().name,
    );

    assert.ok(seen.includes('hooked') && seen.includes('started'));
  });

  it('is() with globs', async () => {
    await same(
      (core) =>
        CRITERIA.map((glob) => [
          core.is({ to: glob }),
          core.is({ from: glob }),
        ]),
      (transition) =>
        CRITERIA.map((glob) => [
          new Glob(glob).matches(transition.$to().name),
          new Glob(glob).matches(transition.$from().name),
        ]),
    );
  });

  it('is() with a transition, but for one from the root', async () => {
    const fromRoot: boolean[][] = [];

    await same(
      (core, previous) => {
        if (!previous) return null;

        if (previous.from().name === '') {
          fromRoot.push([
            core.is(previous),
            core.to() === previous.to() && core.from() === previous.from(),
          ]);

          return null;
        }

        return core.is(previous);
      },
      (transition, previous) =>
        previous && previous.from().name !== ''
          ? transition.to() === previous.to() &&
            transition.from() === previous.from()
          : null,
    );

    // Core skips an empty `from` name, so any origin matches the root.
    assert.ok(fromRoot.some((each) => each.join() === 'true,false'));
  });

  it('router.urlService in a hook', async () => {
    const seen = await same(
      (core) => core.router.urlService.url(),
      (transition) => requireUrlService(transition.router).url(),
    );

    assert.ok(seen.includes('/other?q=a'));
  });

  it('router.urlService in redirectTo', async () => {
    const land = async (
      router: UIRouter,
      search: (transition: Transition) => RawParams,
    ) => {
      router.stateRegistry.register({ name: 'tour' });
      router.stateRegistry.register({
        name: 'home',
        redirectTo: (transition) =>
          search(transition).tour ? 'tour' : undefined,
      });
      await router.stateService.go('home');
      const first = router.globals.current.name;
      router.urlService!.url('/?tour=1');
      await router.stateService.go('home', {}, { reload: true });

      return [first, router.globals.current.name];
    };

    // SAFETY: core's router has every member used here.
    const core = coreRouter() as unknown as UIRouter;
    const expected = await land(core, () => core.urlService!.search());

    assert.deepEqual(expected, ['home', 'tour']);
    assert.deepEqual(
      await land(runtimeRouter(), ({ router }) =>
        requireUrlService(router).search(),
      ),
      expected,
    );
  });
});

describe('what replaces the other core members without ./compat', () => {
  const both = () => {
    const core = coreRouter();
    const router = runtimeRouter();

    for (const state of states()) {
      router.stateRegistry.register({ ...state });
      // SAFETY: core reads the same declaration.
      core.stateRegistry.register(
        state as Parameters<CoreRouter['stateRegistry']['register']>[0],
      );
    }

    return {
      core,
      router,
      pairs: router.stateRegistry.get().map(({ name }) => ({
        name: name!,
        ours: router.stateRegistry.matcher.find(name)!,
        theirs: core.stateRegistry.matcher.find(name!),
      })),
    };
  };

  it('StateObject#fqn(), root(), $$state() and is()', () => {
    const { pairs, router } = both();

    for (const { name, ours, theirs } of pairs) {
      assert.equal(String(ours), theirs.fqn(), name);
      assert.equal(ours.path[0].name, theirs.root().name);
      assert.equal(ours.path[0], router.stateRegistry.root());
      assert.equal(ours.self.$$state!(), ours);

      for (const other of pairs) {
        const isState = ours === other.ours;
        assert.equal(isState, theirs.is(other.theirs));
        assert.equal(
          ours.self === other.ours.self,
          theirs.is(other.theirs.self),
        );
        // Core compares fqn(), which repeats a dotted name's parent.
        assert.equal(String(ours) === other.name, theirs.is(other.name));
      }
    }

    const item = pairs.find(({ name }) => name === 'list.item')!;
    assert.equal(item.theirs.fqn(), 'list.list.item');
    assert.equal(item.theirs.is('list.item'), false);
  });

  it('StateObject#parameters() and parameter()', () => {
    const { pairs } = both();
    const ids = (list: readonly { id: string }[]) => list.map(({ id }) => id);

    for (const { ours, theirs } of pairs) {
      assert.deepEqual(ids(stateParameters(ours)), ids(theirs.parameters()));

      for (const id of ['id', 'tab', 'item', 'note', '#', 'none'])
        assert.equal(stateParameter(ours, id)?.id, theirs.parameter(id)?.id);
    }
  });

  it('StateMatcher#isRelative() and resolvePath()', () => {
    const { core, router } = both();
    const { matcher } = router.stateRegistry;

    for (const name of ['', 'list', '.item', '^', '^.other', 'a.b', '.'])
      assert.equal(
        /^[.^]/.test(name),
        core.stateRegistry.matcher.isRelative(name),
        name,
      );

    for (const [name, base] of [
      ['.item', 'list'],
      ['^', 'list.item'],
      ['^.item', 'list.item'],
      ['^.^.other', 'list.item'],
      ['.', 'list'],
    ])
      assert.equal(
        matcher.find(name, base)?.name,
        core.stateRegistry.matcher.resolvePath(name, base),
        name,
      );

    // Core names a state whether or not it is registered.
    assert.equal(matcher.find('.none', 'list'), undefined);
    assert.equal(
      core.stateRegistry.matcher.resolvePath('.none', 'list'),
      'list.none',
    );
  });

  it('UrlMatcher#parameter()', () => {
    const { pairs } = both();
    let found = 0;

    for (const { ours, theirs } of pairs)
      for (const id of ['id', 'tab', 'q', 'item', 'note', 'none'])
        for (const inherit of [true, false]) {
          const param = ours.url
            ?.parameters({ inherit })
            .reverse()
            .find((each) => each.id === id);

          assert.equal(param?.id, theirs.url?.parameter(id, { inherit })?.id);
          assert.equal(
            param?.dynamic,
            theirs.url?.parameter(id, { inherit })?.dynamic,
          );
          found += param ? 1 : 0;
        }

    assert.ok(found > 0);
  });

  it('urlRuleFactory.compile()', () => {
    const { core, router } = both();
    const [pattern, url] = ['/x/{id:int}?q', '/x/12'];

    assert.deepEqual(
      { ...router.urlMatcherFactory!.compile(pattern).exec(url, { q: 'a' }) },
      {
        ...core.urlService.rules.urlRuleFactory
          .compile(pattern)
          .exec(url, { q: 'a' }),
      },
    );
  });

  it('registering a class marked __uiRouterState', () => {
    class Marked {
      static __uiRouterState = true;
      name = 'marked';
      url = '/marked';
    }

    const { core, router } = both();

    assert.equal(
      router.stateRegistry.register(new Marked()).self.name,
      core.stateRegistry.register(Marked).self.name,
    );
  });

  it("Param#raw, but for a declaration's own", () => {
    const own = (id: string, raw?: boolean): StateDeclaration => ({
      name: id,
      url: `/${id}/{${id}:slug}/:plain`,
      params: raw === undefined ? {} : { [id]: { raw, dynamic: false } },
    });

    const type = {
      encode: String,
      decode: String,
      is: () => true,
      pattern: /.*/,
      raw: true,
      equals: Object.is,
    };

    const read = (raw?: boolean) => {
      const core = coreRouter();
      const router = runtimeRouter();
      core.urlService.config.type('slug', type);
      router.urlService!.config.type('slug', type);
      const ours = router.stateRegistry.register(own('a', raw)).params;

      // SAFETY: core reads the same declaration.
      const theirs = core.stateRegistry.register(
        own('a', raw) as Parameters<CoreRouter['stateRegistry']['register']>[0],
      ).params;

      return ['a', 'plain'].map((id) => [
        Boolean(ours[id].type.raw),
        theirs[id].raw,
      ]);
    };

    assert.deepEqual(read(), [
      [true, true],
      [false, false],
    ]);
    assert.deepEqual(read(false)[0], [true, false]);
  });

  it("the globals' queues, which hold one transition", async () => {
    const run = async (router: UIRouter) => {
      for (const name of ['list', 'other'])
        await router.stateService.go(name, { id: '1' });

      return router.globals.successfulTransitions;
    };

    const core = async () =>
      // SAFETY: core's router has every member used here.
      (await run(
        both().core as unknown as UIRouter,
      )) as unknown as CoreRouter['globals']['successfulTransitions'];

    const ours = () => run(both().router);

    const [queue, theirs] = [await ours(), await core()];
    const last = queue.peekTail()!;
    assert.equal(last.to().name, theirs.peekHead().to().name);
    assert.equal(theirs.size(), 1);
    assert.deepEqual(queue.clear(), [last]);
    assert.equal(theirs.dequeue().to().name, 'other');
    assert.equal(queue.peekTail(), theirs.peekHead());
    assert.equal(theirs.size(), 0);

    const removed = await core();
    assert.equal(removed.remove(removed.peekHead()).to().name, 'other');
    assert.equal(removed.peekTail(), undefined);
  });
});
