import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { ENGINES, gate, recordTrace } from './engines.ts';
import type {
  Capability,
  EngineRouter,
  EngineState,
  RouterEngine,
} from './engines.ts';

// The state tree half of the #2636 oracle: registration, nesting and the
// stateService queries, recorded from @uirouter/core and replayed per engine.

interface TreeCase {
  label: string;
  needs: Capability[];
  run(engine: RouterEngine): object | Promise<object>;
  expected: object;
}

interface TreeData {
  a?: number;
  b?: number;
  shared?: string;
}

const names = (states: readonly { name?: string | undefined }[]) =>
  states.map(({ name = '?' }) => name);

// Registration and flush order are core internals; the suites compare sets.
const sorted = (values: string[]) =>
  values.sort((left, right) => left.localeCompare(right));

const parentOf = (router: EngineRouter, state: string) =>
  router.stateRegistry.get('^', state)?.name;

// An absolute href's origin is the location's; the suites compare its path.
const pathOf = (href: string | null) =>
  href === null ? null : new URL(href, 'http://origin.invalid').pathname;

const register = (router: EngineRouter, states: EngineState[]) => {
  for (const state of states) router.stateRegistry.register(state);
};

const cases: TreeCase[] = [
  {
    label: 'register and get',
    needs: ['stateTree'],
    run(engine) {
      const router = engine.create();
      const declaration = { name: 'a', url: '/a' };
      const registered = router.stateRegistry.register(declaration);
      register(router, [{ name: 'a.b', url: '/b' }]);

      return {
        registered: registered.name,
        sameDeclaration: router.stateRegistry.get('a') === declaration,
        all: names(router.stateRegistry.get()),
        child: router.stateRegistry.get('a.b')?.name,
        relative: router.stateRegistry.get('.b', 'a')?.name,
        missing: router.stateRegistry.get('nope'),
      };
    },
    expected: {
      registered: 'a',
      sameDeclaration: true,
      all: ['', 'a', 'a.b'],
      child: 'a.b',
      relative: 'a.b',
      missing: null,
    },
  },
  {
    label: 'dotted and parent: nesting',
    needs: ['stateTree', 'href'],
    run(engine) {
      const router = engine.create();
      register(router, [
        { name: 'a', url: '/a' },
        { name: 'a.b', url: '/b' },
        { name: 'c', parent: 'a', url: '/c' },
        { name: 'd', parent: 'a.b', url: '/d' },
      ]);

      return {
        parents: ['a', 'a.b', 'c', 'd'].map((name) => parentOf(router, name)),
        hrefs: ['a.b', 'c', 'd'].map((name) => router.stateService.href(name)),
      };
    },
    expected: {
      parents: ['', 'a', 'a', 'a.b'],
      hrefs: ['/a/b', '/a/c', '/a/b/d'],
    },
  },
  {
    label: 'orphans wait for their parent',
    needs: ['stateTree', 'href'],
    run(engine) {
      const router = engine.create();
      const changes: string[] = [];
      router.stateRegistry.onStatesChanged((event, states) =>
        changes.push(`${event} ${sorted(names(states)).join(',')}`),
      );
      register(router, [
        { name: 'a.b.c', url: '/c' },
        { name: 'x', parent: 'a.b', url: '/x' },
      ]);
      const orphaned = names(router.stateRegistry.get());
      register(router, [{ name: 'a.b', url: '/b' }]);
      const halfway = names(router.stateRegistry.get());
      register(router, [{ name: 'a', url: '/a' }]);

      return {
        orphaned,
        halfway,
        all: sorted(names(router.stateRegistry.get())),
        changes,
        href: router.stateService.href('a.b.c'),
      };
    },
    expected: {
      orphaned: [''],
      halfway: [''],
      all: ['', 'a', 'a.b', 'a.b.c', 'x'],
      changes: ['registered a,a.b,a.b.c,x'],
      href: '/a/b/c',
    },
  },
  {
    label: 'deregister removes the subtree',
    needs: ['stateTree', 'href'],
    run(engine) {
      const router = engine.create();
      const changes: string[] = [];
      register(router, [
        { name: 'a', url: '/a' },
        { name: 'a.b', url: '/b' },
        { name: 'a.b.c', url: '/c' },
        { name: 'd', parent: 'a', url: '/d' },
        { name: 'e', url: '/e' },
      ]);
      router.stateRegistry.onStatesChanged((event, states) =>
        changes.push(`${event} ${sorted(names(states)).join(',')}`),
      );

      const removed = sorted(names(router.stateRegistry.deregister('a')));

      assert.throws(() => router.stateRegistry.deregister('nope'));

      return {
        removed,
        all: names(router.stateRegistry.get()),
        changes,
        href: router.stateService.href('a.b'),
      };
    },
    expected: {
      removed: ['a', 'a.b', 'a.b.c', 'd'],
      all: ['', 'e'],
      changes: ['deregistered a,a.b,a.b.c,d'],
      href: null,
    },
  },
  {
    label: 'abstract states',
    needs: ['stateTree', 'transitions', 'href'],
    async run(engine) {
      const router = engine.create();
      const trace = recordTrace(engine, router, { hooks: [] });
      register(router, [
        { name: 'abs', url: '/abs', abstract: true },
        { name: 'abs.child', url: '/child' },
      ]);
      await trace.outcome('go abs', router.stateService.go('abs'));
      await trace.outcome('go abs.child', router.stateService.go('abs.child'));

      return {
        // The ERROR's detail is core's rejection text; only the type is the contract.
        events: trace.events.map((event) =>
          event.replace(/ ERROR .*/, ' ERROR'),
        ),
        href: router.stateService.href('abs'),
        abstract: router.stateRegistry.get('abs')?.abstract,
        snapshot: trace.snapshot(),
      };
    },
    expected: {
      events: [
        'defaultErrorHandler ERROR',
        'go abs rejected ERROR',
        'go abs.child resolved abs.child',
      ],
      href: '/abs',
      abstract: true,
      snapshot: {
        current: 'abs.child',
        params: { '#': null },
        url: '/abs/child',
      },
    },
  },
  {
    label: 'urls, params and data inherit down the tree',
    needs: ['stateTree', 'transitions', 'href'],
    async run(engine) {
      const router = engine.create();
      const trace = recordTrace(engine, router, { hooks: [] });
      register(router, [
        {
          name: 'p',
          url: '/p/:id',
          params: { q: { value: 'x' } },
          data: { a: 1, shared: 'parent' },
        },
        { name: 'p.c', url: '/c?s', data: { b: 2, shared: 'child' } },
      ]);

      // SAFETY: both declarations set TreeData; registration layers them by prototype.
      const data = router.stateRegistry.get('p.c')?.data as TreeData;

      await trace.outcome(
        'go',
        router.stateService.go('p.c', { id: '1', s: 'z' }),
      );

      return {
        data: { a: data.a, b: data.b, shared: data.shared },
        href: router.stateService.href('p.c', { id: '2' }),
        events: trace.events,
        snapshot: trace.snapshot(),
      };
    },
    expected: {
      data: { a: 1, b: 2, shared: 'child' },
      href: '/p/2/c?s=z',
      events: ['go resolved p.c'],
      snapshot: {
        current: 'p.c',
        params: { '#': null, id: '1', q: 'x', s: 'z' },
        url: '/p/1/c?s=z',
      },
    },
  },
  {
    label: 'is and includes',
    needs: ['stateTree', 'transitions'],
    async run(engine) {
      const router = engine.create();
      register(router, [
        { name: 'a', url: '/a/:id' },
        { name: 'a.b', url: '/b' },
        { name: 'a.c', url: '/c' },
      ]);
      await router.stateService.go('a.b', { id: '1' });
      const { stateService } = router;

      return {
        is: [
          stateService.is('a.b'),
          stateService.is('a'),
          stateService.is('a.b', { id: '1' }),
          stateService.is('a.b', { id: '2' }),
          stateService.is('.b', undefined, { relative: 'a' }),
          stateService.is('nope'),
        ],
        includes: [
          stateService.includes('a'),
          stateService.includes('a.b'),
          stateService.includes('a.c'),
          stateService.includes('*.b'),
          stateService.includes('a.**'),
          stateService.includes('a', { id: '1' }),
          stateService.includes('a', { id: '2' }),
          stateService.includes('nope'),
        ],
      };
    },
    expected: {
      is: [true, false, true, false, true, undefined],
      includes: [true, true, false, true, true, true, false, undefined],
    },
  },
  {
    label: 'href',
    needs: ['stateTree', 'transitions', 'href'],
    async run(engine) {
      const router = engine.create();
      register(router, [
        { name: 'a', url: '/a/:id' },
        { name: 'a.b', url: '/b?q' },
        { name: 'a.c', url: '/c' },
        { name: 'nourl' },
      ]);
      const { stateService } = router;
      const before = stateService.href('a.c');
      await stateService.go('a.b', { id: '1' });

      return {
        before,
        inherited: stateService.href('a.c'),
        uninherited: stateService.href('a.c', {}, { inherit: false }),
        withParams: stateService.href('a.b', { id: 'x y', q: '1' }),
        absolute: pathOf(
          stateService.href('a.b', { id: '2' }, { absolute: true }),
        ),
        relative: stateService.href('^.c', {}, { relative: 'a.b' }),
        noUrl: stateService.href('nourl'),
        missing: stateService.href('nope'),
      };
    },
    expected: {
      before: null,
      inherited: '/a/1/c',
      uninherited: null,
      withParams: '/a/x%20y/b?q=1',
      absolute: '/a/2/b',
      relative: '/a/1/c',
      noUrl: null,
      missing: null,
    },
  },
  {
    label: 'target',
    needs: ['stateTree', 'transitions'],
    run(engine) {
      const router = engine.create();
      register(router, [
        { name: 'a', url: '/a/:id' },
        { name: 'a.b', url: '/b' },
      ]);
      const { stateService } = router;

      const describe = (target: ReturnType<typeof stateService.target>) => ({
        name: target.name(),
        params: target.params(),
        valid: target.valid(),
        exists: target.exists(),
        // Core's message text is not the contract, only that there is one.
        error: target.error() !== undefined,
      });

      return [
        describe(stateService.target('a.b', { id: '1' })),
        describe(stateService.target('^', {}, { relative: 'a.b' })),
        describe(stateService.target('nope')),
      ];
    },
    expected: [
      {
        name: 'a.b',
        params: { id: '1' },
        valid: true,
        exists: true,
        error: false,
      },
      {
        name: 'a',
        params: {},
        valid: true,
        exists: true,
        error: false,
      },
      {
        name: 'nope',
        params: {},
        valid: false,
        exists: false,
        error: true,
      },
    ],
  },
];

for (const engine of ENGINES) {
  describe(`differential: state tree on ${engine.name}`, () => {
    for (const { label, needs, run, expected } of cases) {
      it(label, gate(engine, needs), async () => {
        assert.deepEqual(await Promise.resolve(run(engine)), expected);
      });
    }
  });
}
