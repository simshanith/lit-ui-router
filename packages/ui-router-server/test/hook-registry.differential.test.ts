import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type {
  EngineHookCriteria,
  EngineHookEvent,
  EngineHookFn,
  EngineHookOptions,
  EngineMatchingNodes,
  EngineParts,
  EngineTreeChanges,
} from '@tools/router-oracle/parts';
import { gate, partsOf } from '@tools/router-oracle/engines';
import { ENGINES } from './runtime-engines.ts';
import type { Capability } from '@tools/router-oracle/engines';

// The hook registry's half of the #2636 R2a oracle: event types, criteria
// matching, globs, registration and run order, recorded from @uirouter/core.
// Core registers its own hooks too, so the suites read only the ones they add.

interface HookCase {
  label: string;
  needs?: Capability[];
  run(parts: EngineParts): object;
  expected: object;
}

type Paths = Record<keyof EngineTreeChanges, string[]>;

const STATES = ['a', 'a.b', 'a.b.c', 'a.c', 'd'];

const withStates = (parts: EngineParts) => {
  for (const name of STATES) parts.stateRegistry.register({ name });

  return parts;
};

const treeOf = (parts: EngineParts, paths: Paths): EngineTreeChanges => {
  const nodes = (names: string[]) =>
    names.map((name) => ({ state: parts.stateObject(name) }));

  return {
    from: nodes(paths.from),
    to: nodes(paths.to),
    exiting: nodes(paths.exiting),
    retained: nodes(paths.retained),
    entering: nodes(paths.entering),
  };
};

// a.b -> a.c
const SIBLING: Paths = {
  from: ['', 'a', 'a.b'],
  to: ['', 'a', 'a.c'],
  exiting: ['a.b'],
  retained: ['', 'a'],
  entering: ['a.c'],
};

// a -> a: a reload-free no-op shape, with nothing entered or exited.
const SAME: Paths = {
  from: ['', 'a'],
  to: ['', 'a'],
  exiting: [],
  retained: ['', 'a'],
  entering: [],
};

const names = (matches: EngineMatchingNodes | null) =>
  matches &&
  Object.fromEntries(
    Object.entries(matches).map(([path, nodes]) => [
      path,
      nodes?.map(({ state }) => state.name) ?? null,
    ]),
  );

/** Registers labelled hooks and reads back only those. */
const labeller = (parts: EngineParts) => {
  const labels = new Map<EngineHookFn, string>();

  const add = (
    event: EngineHookEvent,
    label: string,
    criteria: EngineHookCriteria = {},
    options?: EngineHookOptions,
  ) => {
    const callback = () => undefined;
    labels.set(callback, label);

    return parts.register(event, criteria, callback, options);
  };

  const own = (event: EngineHookEvent) =>
    parts.getHooks(event).filter(({ callback }) => labels.has(callback));

  const label = (callback: EngineHookFn) => labels.get(callback);

  return { add, own, label };
};

const SENTINEL = { transition: true };

const MATCHING: [string, EngineHookCriteria][] = [
  ['all', {}],
  ['to name', { to: 'a.c' }],
  ['to parent name', { to: 'a' }],
  ['to one segment', { to: 'a.*' }],
  ['to top level', { to: '*' }],
  ['to anything', { to: '**' }],
  ['to subtree', { to: 'a.**' }],
  ['to suffix', { to: '**.c' }],
  ['from and to', { from: 'a.b', to: 'a.c' }],
  ['from mismatch', { from: 'a.c' }],
  ['exiting', { exiting: 'a.b' }],
  ['exiting any', { exiting: '**' }],
  ['retained', { retained: 'a' }],
  ['retained root', { retained: '' }],
  ['entering mismatch', { entering: 'nope' }],
  ['false', { to: false }],
  ['true', { to: true, entering: true }],
  ['function', { to: (state) => state.name === 'a.c' }],
  ['function on each state', { retained: (state) => state.path.length > 1 }],
  // SAFETY: a criterion's truthy result counts, though both type it boolean.
  ['truthy function', { to: (() => 1) as never }],
  ['function rejecting', { to: () => false }],
  // SAFETY: core matches a glob list at runtime, though its type omits one.
  ['glob list', { to: ['x', 'a.c'] as never }],
  // SAFETY: as above.
  ['glob list mismatch', { to: ['x', 'y'] as never }],
];

const cases: HookCase[] = [
  {
    label: 'event types and phases',
    run({ events, pathTypes, TransitionHookPhase, TransitionHookScope }) {
      const describeEvent = ({
        name,
        hookPhase,
        hookOrder,
        criteriaMatchPath,
        reverseSort,
        synchronous,
      }: ReturnType<typeof events>[number]) =>
        [
          name,
          TransitionHookPhase[hookPhase],
          hookOrder,
          criteriaMatchPath.name,
          TransitionHookScope[criteriaMatchPath.scope],
          reverseSort,
          synchronous,
        ].join(' ');

      const namesIn = (phase: number) => events(phase).map(({ name }) => name);

      return {
        all: events().map(describeEvent),
        create: namesIn(TransitionHookPhase.CREATE),
        before: namesIn(TransitionHookPhase.BEFORE),
        run: namesIn(TransitionHookPhase.RUN),
        success: namesIn(TransitionHookPhase.SUCCESS),
        error: namesIn(TransitionHookPhase.ERROR),
        paths: Object.entries(pathTypes()).map(
          ([key, path]) =>
            `${key} ${path?.name} ${TransitionHookScope[path?.scope ?? -1]}`,
        ),
        phases: [0, 1, 2, 3, 4].map((phase) => TransitionHookPhase[phase]),
        scopes: [TransitionHookScope.TRANSITION, TransitionHookScope.STATE],
      };
    },
    expected: {
      all: [
        'onCreate CREATE 0 to TRANSITION false true',
        'onBefore BEFORE 0 to TRANSITION false false',
        'onStart RUN 0 to TRANSITION false false',
        'onExit RUN 100 exiting STATE true false',
        'onRetain RUN 200 retained STATE false false',
        'onEnter RUN 300 entering STATE false false',
        'onFinish RUN 400 to TRANSITION false false',
        'onSuccess SUCCESS 0 to TRANSITION false true',
        'onError ERROR 0 to TRANSITION false true',
      ],
      create: ['onCreate'],
      before: ['onBefore'],
      run: ['onStart', 'onExit', 'onRetain', 'onEnter', 'onFinish'],
      success: ['onSuccess'],
      error: ['onError'],
      paths: [
        'to to TRANSITION',
        'from from TRANSITION',
        'exiting exiting STATE',
        'retained retained STATE',
        'entering entering STATE',
      ],
      phases: ['CREATE', 'BEFORE', 'RUN', 'SUCCESS', 'ERROR'],
      scopes: [0, 1],
    },
  },
  {
    label: 'registration options and deregistration',
    run(parts) {
      const { add, own, label } = labeller(parts);
      const bind = { self: true };

      const labels = () =>
        own('onStart').map(({ callback }) => label(callback));

      add('onStart', 'first');

      const second = add(
        'onStart',
        'second',
        { to: 'a' },
        { priority: 5, bind, invokeLimit: 2 },
      );

      add('onStart', 'third');
      const [first, middle] = own('onStart');
      const registered = labels();
      second();
      const afterReturned = labels();
      second();
      own('onStart')[1]?.deregister();
      const afterMethod = labels();

      return {
        registered,
        first: {
          priority: first?.priority,
          bind: first?.bind,
          invokeLimit: first?.invokeLimit,
          invokeCount: first?.invokeCount,
          event: first?.eventType.name,
        },
        second: {
          priority: middle?.priority,
          bind: middle?.bind === bind,
          invokeLimit: middle?.invokeLimit,
          deregistered: middle?._deregistered,
        },
        afterReturned,
        afterMethod,
      };
    },
    expected: {
      registered: ['first', 'second', 'third'],
      first: {
        priority: 0,
        bind: null,
        invokeLimit: undefined,
        invokeCount: 0,
        event: 'onStart',
      },
      second: {
        priority: 5,
        bind: true,
        invokeLimit: 2,
        deregistered: true,
      },
      afterReturned: ['first', 'third'],
      afterMethod: ['first'],
    },
  },
  {
    label: 'one registration method per event',
    run(parts) {
      const { add, own } = labeller(parts);
      // SAFETY: every event type's name is a registration method.
      const events = parts.events().map(({ name }) => name as EngineHookEvent);

      for (const event of events) add(event, event);

      return Object.fromEntries(
        events.map((event) => [
          event,
          own(event).map(({ eventType }) => eventType.name),
        ]),
      );
    },
    expected: {
      onCreate: ['onCreate'],
      onBefore: ['onBefore'],
      onStart: ['onStart'],
      onExit: ['onExit'],
      onRetain: ['onRetain'],
      onEnter: ['onEnter'],
      onFinish: ['onFinish'],
      onSuccess: ['onSuccess'],
      onError: ['onError'],
    },
  },
  {
    label: 'criteria matching',
    run(parts) {
      const { add, own } = labeller(withStates(parts));
      const tree = treeOf(parts, SIBLING);

      for (const [label, criteria] of MATCHING)
        add('onBefore', label, criteria);

      return Object.fromEntries(
        own('onBefore').map((hook, index) => [
          MATCHING[index]?.[0],
          names(hook.matches(tree)),
        ]),
      );
    },
    expected: {
      all: {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: ['', 'a'],
        entering: ['a.c'],
      },
      'to name': {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: ['', 'a'],
        entering: ['a.c'],
      },
      'to parent name': null,
      'to one segment': {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: ['', 'a'],
        entering: ['a.c'],
      },
      'to top level': null,
      'to anything': {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: ['', 'a'],
        entering: ['a.c'],
      },
      'to subtree': {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: ['', 'a'],
        entering: ['a.c'],
      },
      'to suffix': {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: ['', 'a'],
        entering: ['a.c'],
      },
      'from and to': {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: ['', 'a'],
        entering: ['a.c'],
      },
      'from mismatch': null,
      exiting: {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: ['', 'a'],
        entering: ['a.c'],
      },
      'exiting any': {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: ['', 'a'],
        entering: ['a.c'],
      },
      retained: {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: ['a'],
        entering: ['a.c'],
      },
      'retained root': {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: [''],
        entering: ['a.c'],
      },
      'entering mismatch': null,
      false: null,
      true: {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: ['', 'a'],
        entering: ['a.c'],
      },
      function: {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: ['', 'a'],
        entering: ['a.c'],
      },
      'function on each state': {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: ['a'],
        entering: ['a.c'],
      },
      'truthy function': {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: ['', 'a'],
        entering: ['a.c'],
      },
      'function rejecting': null,
      'glob list': {
        to: ['a.c'],
        from: ['a.b'],
        exiting: ['a.b'],
        retained: ['', 'a'],
        entering: ['a.c'],
      },
      'glob list mismatch': null,
    },
  },
  {
    label: 'empty paths and the transition argument',
    run(parts) {
      const { add, own } = labeller(withStates(parts));
      const tree = treeOf(parts, SAME);
      const seen: unknown[] = [];
      add('onBefore', 'all');
      add('onBefore', 'entering true', { entering: true });
      add('onBefore', 'entering function', { entering: () => true });
      add('onBefore', 'entering glob', { entering: '**' });
      add('onBefore', 'transition', {
        to: (state, transition) => {
          seen.push(state.name);

          return transition === SENTINEL;
        },
      });

      const [all, enteringTrue, enteringFunction, enteringGlob, transition] =
        own('onBefore');

      return {
        all: names(all?.matches(tree) ?? null),
        enteringTrue: names(enteringTrue?.matches(tree) ?? null),
        enteringFunction: names(enteringFunction?.matches(tree) ?? null),
        enteringGlob: names(enteringGlob?.matches(tree) ?? null),
        withTransition: names(transition?.matches(tree, SENTINEL) ?? null),
        withoutTransition: names(transition?.matches(tree) ?? null),
        seen,
      };
    },
    expected: {
      all: {
        to: ['a'],
        from: ['a'],
        exiting: [],
        retained: ['', 'a'],
        entering: [],
      },
      enteringTrue: {
        to: ['a'],
        from: ['a'],
        exiting: [],
        retained: ['', 'a'],
        entering: [],
      },
      enteringFunction: null,
      enteringGlob: null,
      withTransition: {
        to: ['a'],
        from: ['a'],
        exiting: [],
        retained: ['', 'a'],
        entering: [],
      },
      withoutTransition: null,
      seen: ['a', 'a'],
    },
  },
  {
    label: 'globs',
    run({ Glob }) {
      const pairs: [string, string][] = [
        ['A', 'A'],
        ['A', 'B'],
        ['A', 'A.C'],
        ['A.B', 'A.B'],
        ['A.B', 'A.B.C'],
        ['foo', 'FOO'],
        ['*', 'A'],
        ['*', 'A.B'],
        ['A.*', 'A.B'],
        ['A.*', 'A'],
        ['A.*', 'A.B.C'],
        ['A.*.*', 'A.B.C'],
        ['A.*.*', 'A.B'],
        ['**', 'A'],
        ['**', 'Z.Y.X'],
        ['**', ''],
        ['A.**', 'A'],
        ['A.**', 'A.C.X'],
        ['A.**', 'Z.Y.X'],
        ['**.X', 'X'],
        ['**.X', 'Z.Y.X'],
        ['**.X', 'A.login.Z'],
        ['A.**.X', 'A.X'],
        ['A.**.X', 'A.B.C.X'],
        ['A.**.X', 'A.B.C'],
        ['', ''],
        ['', 'A'],
        // Segments are regex source in core: '+' and '.' keep their regex meaning.
        ['a+', 'aaa'],
        ['a.b', 'a.b'],
      ];

      return {
        matches: pairs.map(
          ([glob, name]) => `${glob} ${name} ${new Glob(glob).matches(name)}`,
        ),
        is: ['a', 'a.*', '**', 'a,b', '!a', 'a.b'].map((text) => Glob.is(text)),
        fromString: ['a.b', 'a.*'].map((text) => {
          const glob = Glob.fromString(text);

          return glob && { text: glob.text, glob: glob.glob };
        }),
      };
    },
    expected: {
      matches: [
        'A A true',
        'A B false',
        'A A.C false',
        'A.B A.B true',
        'A.B A.B.C false',
        'foo FOO false',
        '* A true',
        '* A.B false',
        'A.* A.B true',
        'A.* A false',
        'A.* A.B.C false',
        'A.*.* A.B.C true',
        'A.*.* A.B false',
        '** A true',
        '** Z.Y.X true',
        '**  true',
        'A.** A true',
        'A.** A.C.X true',
        'A.** Z.Y.X false',
        '**.X X true',
        '**.X Z.Y.X true',
        '**.X A.login.Z false',
        'A.**.X A.X true',
        'A.**.X A.B.C.X true',
        'A.**.X A.B.C false',
        '  true',
        ' A false',
        'a+ aaa true',
        'a.b a.b true',
      ],
      is: [false, true, true, true, true, false],
      fromString: [null, { text: 'a.*', glob: ['a', '*'] }],
    },
  },
  {
    label: 'state hooks run by depth, then priority, then registration',
    run(parts) {
      const { add, label } = labeller(withStates(parts));
      add('onEnter', 'plain');
      add('onEnter', 'subtree high', { entering: 'a.**' }, { priority: 10 });
      add('onEnter', 'a.b low', { entering: 'a.b' }, { priority: -5 });
      add('onEnter', 'late high', {}, { priority: 10 });
      add('onExit', 'exit plain');
      add('onExit', 'exit high', {}, { priority: 1 });
      add('onRetain', 'retain');

      const tree = treeOf(parts, {
        from: ['', 'd'],
        to: ['', 'a', 'a.b', 'a.b.c'],
        exiting: ['d'],
        retained: [''],
        entering: ['a', 'a.b', 'a.b.c'],
      });

      const back = treeOf(parts, {
        from: ['', 'a', 'a.b', 'a.b.c'],
        to: ['', 'd'],
        exiting: ['a', 'a.b', 'a.b.c'],
        retained: [''],
        entering: ['d'],
      });

      const order = (event: EngineHookEvent, changes: EngineTreeChanges) =>
        parts
          .buildHooks(event, changes)
          .filter(({ hook }) => label(hook.callback))
          .map(({ hook, state }) => `${label(hook.callback)} @${state}`);

      return {
        enter: order('onEnter', tree),
        exit: order('onExit', back),
        retain: order('onRetain', tree),
      };
    },
    expected: {
      enter: [
        'subtree high @a',
        'late high @a',
        'plain @a',
        'subtree high @a.b',
        'late high @a.b',
        'plain @a.b',
        'a.b low @a.b',
        'subtree high @a.b.c',
        'late high @a.b.c',
        'plain @a.b.c',
      ],
      exit: [
        'exit high @a.b.c',
        'exit plain @a.b.c',
        'exit high @a.b',
        'exit plain @a.b',
        'exit high @a',
        'exit plain @a',
      ],
      retain: ['retain @'],
    },
  },
  {
    label: 'transition hooks run by priority, then registration',
    run(parts) {
      const { add, label } = labeller(withStates(parts));
      add('onStart', 'zero');
      add('onStart', 'negative', {}, { priority: -1 });
      add('onStart', 'high', {}, { priority: 3 });
      add('onStart', 'zero again', { to: 'a.**' });
      add('onStart', 'other target', { to: 'd' }, { priority: 100 });
      add('onStart', 'high again', {}, { priority: 3 });

      return {
        start: parts
          .buildHooks('onStart', treeOf(parts, SIBLING))
          .filter(({ hook }) => label(hook.callback))
          .map(({ hook, state }) => `${label(hook.callback)} ${state}`),
      };
    },
    expected: {
      start: [
        'high null',
        'high again null',
        'zero null',
        'zero again null',
        'negative null',
      ],
    },
  },
];

for (const engine of ENGINES) {
  describe(`differential: hook registry on ${engine.name}`, () => {
    for (const { label, needs = [], run, expected } of cases) {
      it(label, gate(engine, ['stateTree', 'hookRegistry', ...needs]), () => {
        assert.deepEqual(run(partsOf(engine)), expected);
      });
    }
  });
}
