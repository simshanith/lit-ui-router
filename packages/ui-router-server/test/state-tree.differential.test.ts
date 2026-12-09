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

// A thrown error's message, compared across engines.
const thrown = (run: () => void): string => {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }

  return 'no error';
};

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
    label: 'parent: names a declaration',
    needs: ['stateTree'],
    run(engine) {
      const router = engine.create();
      const a = { name: 'a', url: '/a' };
      register(router, [a, { name: 'b', parent: 'a' }]);
      register(router, [{ name: 'c', parent: a }]);

      return {
        parents: ['a', 'b', 'c'].map((name) => parentOf(router, name)),
        root: router.stateRegistry.root().name,
      };
    },
    expected: { parents: ['', 'a', 'a'], root: '' },
  },
  {
    label: 'relative and object lookups',
    needs: ['stateTree'],
    run(engine) {
      const router = engine.create();
      const a = { name: 'a' };
      const registered = router.stateRegistry.register(a);
      register(router, [{ name: 'a.b' }, { name: 'a.c' }]);
      const { stateRegistry } = router;

      const lookup = (name: string, base?: string) =>
        stateRegistry.get(name, base)?.name ?? null;

      return {
        relative: [
          lookup('^', 'a.b'),
          lookup('^', 'a'),
          lookup('^.c', 'a.b'),
          lookup('.', 'a'),
          lookup('.c', 'a'),
          lookup('^.nope', 'a.b'),
          lookup('a.b', 'nope'),
        ],
        // SAFETY: core looks a registered StateObject up as its declaration.
        byState: stateRegistry.get(registered as EngineState) === a,
        byDeclaration: stateRegistry.get(a) === a,
        byLookalike: stateRegistry.get({ name: 'a' }),
        byNameless: stateRegistry.get({}),
      };
    },
    expected: {
      relative: ['a', '', 'a.c', 'a', 'a.c', null, 'a.b'],
      byState: true,
      byDeclaration: true,
      byLookalike: null,
      byNameless: null,
    },
  },
  {
    label: 'registration and lookup errors',
    needs: ['stateTree'],
    run(engine) {
      const router = engine.create();
      register(router, [{ name: 'a' }, { name: 'q.orphan' }]);
      const { stateRegistry } = router;

      return [
        () => stateRegistry.register({ name: 'a' }),
        () => stateRegistry.register({ name: 'q.orphan' }),
        () => stateRegistry.register({}),
        () => stateRegistry.deregister('nope'),
        () => stateRegistry.get('^'),
        () => stateRegistry.get('^', ''),
        () => stateRegistry.get('^.^', 'a'),
        () => stateRegistry.register({ name: 'a.b', parent: 'a' }),
        () => stateRegistry.register({ name: '^.up' }),
        () => stateRegistry.register({ name: 'up', parent: '^' }),
        () => stateRegistry.register({ name: '.x.y' }),
        // SAFETY: a deliberately invalid declaration; register must reject it.
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core checks the name's type at runtime
        () => stateRegistry.register({ name: 1 } as unknown as EngineState),
        () => stateRegistry.deregister({ name: 'nope' }),
        () => stateRegistry.register({ name: 'a.c' }),
      ].map(thrown);
    },
    expected: [
      "State 'a' is already defined",
      "State 'q.orphan' is already defined",
      'State must have a valid name',
      "Can't deregister state; not found: nope",
      "No reference point given for path '^'",
      "No reference point given for path '^'",
      "Path '^.^' not valid for state 'a'",
      "States that specify the 'parent:' property should not have a '.' in their name (a.b)",
      "No reference point given for path '^'",
      "No reference point given for path '^'",
      "No reference point given for path '.x'",
      'State must have a valid name',
      "Can't deregister state; not found: [object Object]",
      'no error',
    ],
  },
  {
    label: 'data inherits by prototype',
    needs: ['stateTree'],
    run(engine) {
      const router = engine.create();
      const child = { name: 'p.c', data: { b: 2, shared: 'child' } };
      const childData = child.data;
      register(router, [
        { name: 'p', data: { a: 1, shared: 'parent' } },
        child,
        { name: 'p.c.leaf' },
        { name: 'bare' },
      ]);
      const { stateRegistry } = router;

      // SAFETY: the declarations above set TreeData, or none.
      const dataOf = (name: string) =>
        stateRegistry.get(name)?.data as TreeData;

      const leaf = dataOf('p.c.leaf');

      return {
        child: { ...dataOf('p.c') },
        leaf: {
          a: leaf.a,
          b: leaf.b,
          shared: leaf.shared,
          own: Object.keys(leaf),
        },
        replaced: child.data !== childData,
        bare: dataOf('bare'),
      };
    },
    expected: {
      child: { b: 2, shared: 'child' },
      leaf: { a: 1, b: 2, shared: 'child', own: [] },
      replaced: true,
      bare: undefined,
    },
  },
  {
    label: 'deregister and listeners',
    needs: ['stateTree'],
    run(engine) {
      const router = engine.create();
      const changes: string[] = [];
      const a = { name: 'a' };

      const stop = router.stateRegistry.onStatesChanged((event, states) =>
        changes.push(`${event} ${sorted(names(states)).join(',')}`),
      );

      register(router, [a, { name: 'a.b' }, { name: 'x.y' }]);
      const removed = names(router.stateRegistry.deregister(a));
      stop();
      register(router, [{ name: 'x' }]);

      return { removed, changes, all: names(router.stateRegistry.get()) };
    },
    expected: {
      removed: ['a.b', 'a'],
      changes: ['registered a', 'registered a.b', 'deregistered a,a.b'],
      all: ['', 'x', 'x.y'],
    },
  },
  {
    label: 'dotted and parent: nesting',
    needs: ['stateTree'],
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
      };
    },
    expected: { parents: ['', 'a', 'a', 'a.b'] },
  },
  {
    label: 'orphans wait for their parent',
    needs: ['stateTree'],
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
        parents: ['a.b.c', 'x'].map((name) => parentOf(router, name)),
      };
    },
    expected: {
      orphaned: [''],
      halfway: [''],
      all: ['', 'a', 'a.b', 'a.b.c', 'x'],
      changes: ['registered a,a.b,a.b.c,x'],
      parents: ['a.b', 'a.b'],
    },
  },
  {
    label: 'deregister removes the subtree',
    needs: ['stateTree'],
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
      };
    },
    expected: {
      removed: ['a', 'a.b', 'a.b.c', 'd'],
      all: ['', 'e'],
      changes: ['deregistered a,a.b,a.b.c,d'],
    },
  },
  {
    label: 'href follows nesting, orphans and deregistration',
    needs: ['stateTree', 'href'],
    run(engine) {
      const router = engine.create();
      register(router, [
        { name: 'a.b.c', url: '/c' },
        { name: 'a', url: '/a' },
        { name: 'a.b', url: '/b' },
        { name: 'c', parent: 'a', url: '/c' },
        { name: 'd', parent: 'a.b', url: '/d' },
      ]);

      const hrefs = () =>
        ['a.b', 'c', 'd', 'a.b.c'].map((name) =>
          router.stateService.href(name),
        );

      const before = hrefs();

      router.stateRegistry.deregister('a.b');

      return { before, after: hrefs() };
    },
    expected: {
      before: ['/a/b', '/a/c', '/a/b/d', '/a/b/c'],
      after: [null, '/a/c', null, null],
    },
  },
  {
    label: 'null urls and lookups',
    needs: ['stateTree'],
    run(engine) {
      const router = engine.create();
      // SAFETY: core's declaration type omits null; core reads a null url as none.
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core reads a null url as none at runtime
      const a = { name: 'a', url: null } as unknown as EngineState;
      register(router, [a, { name: 'a.b' }]);
      const { stateRegistry } = router;

      return {
        // SAFETY: core's get() type omits null; core reads a null lookup as no state.
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- core reads a null lookup as no state at runtime
        nullLookup: stateRegistry.get(null as unknown as string),
        registered: stateRegistry.get('a') === a,
        child: stateRegistry.get('a.b')?.name,
        all: names(stateRegistry.get()),
      };
    },
    expected: {
      nullLookup: null,
      registered: true,
      child: 'a.b',
      all: ['', 'a', 'a.b'],
    },
  },
  {
    label: 'names off the object prototype',
    needs: ['stateTree'],
    run(engine) {
      const router = engine.create();
      register(router, [{ name: '__proto__' }, { name: '__proto__.kid' }]);
      const { stateRegistry } = router;

      return {
        constructor: stateRegistry.get('constructor'),
        found: stateRegistry.get('__proto__')?.name,
        parent: parentOf(router, '__proto__.kid'),
        removed: names(stateRegistry.deregister('__proto__')),
        after: names(stateRegistry.get()),
      };
    },
    expected: {
      constructor: null,
      found: '__proto__',
      parent: '__proto__',
      removed: ['__proto__.kid', '__proto__'],
      after: [''],
    },
  },
  {
    label: 'listeners unsubscribe one registration at a time',
    needs: ['stateTree'],
    run(engine) {
      const { stateRegistry } = engine.create();
      const calls: string[] = [];
      const twice = () => calls.push('twice');
      stateRegistry.onStatesChanged(twice);
      const stopOne = stateRegistry.onStatesChanged(twice);
      let stopLater = () => {};

      stateRegistry.onStatesChanged(() => {
        calls.push('first');
        stopLater();
      });
      stopLater = stateRegistry.onStatesChanged(() => calls.push('later'));

      stopOne();
      stateRegistry.register({ name: 'a' });
      const firstDispatch = calls.splice(0);
      stateRegistry.register({ name: 'b' });

      return { firstDispatch, secondDispatch: calls };
    },
    expected: {
      firstDispatch: ['twice', 'first'],
      secondDispatch: ['twice', 'first'],
    },
  },
  {
    label: 'dispose drops the orphan queue',
    needs: ['stateTree'],
    run(engine) {
      const { stateRegistry } = engine.create();
      stateRegistry.register({ name: 'q.o' });
      stateRegistry.dispose();

      return {
        reregistered: thrown(() => stateRegistry.register({ name: 'q.o' })),
        all: names(stateRegistry.get()),
      };
    },
    expected: { reregistered: 'no error', all: [] },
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
