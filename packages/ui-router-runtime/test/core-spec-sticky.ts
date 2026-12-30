// Ported from @uirouter/sticky-states 1.5.1 (MIT, Copyright (c) 2013-2015 The AngularUI Team, Karsten Sperling) — test/stickySpec.ts, https://github.com/ui-router/sticky-states
import { TransitionHookPhase, TransitionHookScope } from '@uirouter/core';
import type {
  RawParams,
  StateDeclaration,
  TransitionOptions,
  ViewConfig,
} from '@uirouter/core';

import type { CoreSpec, CoreSpecCase } from './core-spec-engine.ts';

// The published plugin on each engine: upstream's cases that reach the router's own paths, events, params, options and resolves, some merged.

/** `go()` to the line's first word, or `exitSticky()` of the state after `exit`. */
type Step =
  | string
  | readonly [
      expected: string,
      options: TransitionOptions & { params?: RawParams },
    ];

const HOOKS = {
  onEnter: '+',
  onExit: '-',
  onInactivate: '~',
  onReactivate: '^',
};

/** Space-separated state names, `*` after a sticky one. */
const tree = (
  names: string,
  extra: Record<string, StateDeclaration> = {},
): StateDeclaration[] =>
  names.split(' ').map((each) => {
    const name = each.replace('*', '');

    return { name, sticky: each.endsWith('*'), ...extra[name] };
  });

/**
 * Each line is a step and what it gives: the hooks in run order (`+` enter,
 * `-` exit, `~` inactivate, `^` reactivate, `?` resolve), the params if any,
 * and the inactive states in parentheses.
 */
const sticky = (
  label: string,
  states: StateDeclaration[],
  steps: readonly Step[],
): CoreSpecCase => ({
  label,
  async run(router, { lines }, { StickyStatesPlugin }) {
    const plugin = router.plugin(StickyStatesPlugin);
    const { stateRegistry, stateService, globals } = router;
    let ran: string[] = [];

    for (const { resolve, ...state } of states) {
      for (const [hook, mark] of Object.entries(HOOKS))
        Object.assign(state, {
          [hook]: () => void ran.push(`${mark}${state.name}`),
        });

      if (resolve)
        Object.assign(state, {
          resolve: { X: () => ran.push(`?${state.name}`) },
        });

      stateRegistry.register(state);
    }

    for (const step of steps) {
      const [line, options] = step instanceof Array ? step : [step];
      const [command, target] = line.split(': ')[0].split(' ');
      ran = [];

      try {
        await (command === 'exit'
          ? plugin.exitSticky(target)
          : stateService.go(command, options?.params, options));
      } catch (error) {
        // SAFETY: the plugin's onCreate hook rejects with the error it threw.
        ran.push(String((error as { detail: unknown }).detail));
      }

      const { '#': _hash, ...params } = globals.params;
      const inactive = plugin.inactives().map(({ name }) => name);

      lines.push(
        [
          `${line.split(': ')[0]}:`,
          ...ran,
          ...Object.values(params).map((value) => JSON.stringify(value)),
          ...(inactive.length > 0 ? [`(${inactive.join(' ')})`] : []),
        ].join(' '),
      );
    }
  },
  expected: steps.map((step) => (step instanceof Array ? step[0] : step)),
});

const SIMPLE = 'main A A._1* A._2* A._2.__1 A._3*';

const cases: CoreSpecCase[] = [
  sticky(
    'simple sticky .go() transitions should inactivate and reactivate A._1 and A._2 and A._3 when transitioning back and forth, and exit them when transitioning to parent A',
    tree(SIMPLE),
    [
      'A: +A',
      'A._1: +A._1',
      'A._2: ~A._1 +A._2 (A._1)',
      'A._3: ~A._2 +A._3 (A._1 A._2)',
      'A._1: ~A._3 ^A._1 (A._2 A._3)',
      'A._3: ~A._1 ^A._3 (A._2 A._1)',
      'A: -A._1 -A._2 -A._3',
      'main: -A +main',
    ],
  ),
  sticky(
    'resolve/controller function should not re-resolve when the sticky state is reactivated, and re-resolve when it is exited/reentered',
    tree(SIMPLE, { 'A._3': { resolve: {} } }),
    [
      'A._3: +A ?A._3 +A._3',
      'A._1: ~A._3 +A._1 (A._3)',
      'A._3: ~A._1 ^A._3 (A._1)',
      'main: -A._1 -A._3 -A +main',
      'A._3: -main +A ?A._3 +A._3',
    ],
  ),
  sticky(
    'with params in sticky state should reload when params change',
    tree('main main.other* main.product* main.product.something', {
      'main.product': { url: '/:id' },
    }),
    [
      [
        'main.product.something: +main +main.product +main.product.something "1"',
        { params: { id: 1 } },
      ],
      'main.other: ~main.product.something ~main.product +main.other (main.product main.product.something)',
      [
        'main.product.something: ~main.other ^main.product ^main.product.something "1" (main.other)',
        { params: { id: 1 } },
      ],
      'main.other: ~main.product.something ~main.product ^main.other (main.product main.product.something)',
      [
        'main.product.something: ~main.other -main.product.something -main.product +main.product +main.product.something "2" (main.other)',
        { params: { id: 2 } },
      ],
    ],
  ),
  sticky(
    'nested sticky .go() transitions should reactivate child-of-sticky states, and exit an inactive child when transitioning to its parent or sibling',
    tree('aside A* A._1* A._1.__1 A._1.__2 A._2* A._2.__2'),
    [
      'A._1.__1: +A +A._1 +A._1.__1',
      'A._2.__2: ~A._1.__1 ~A._1 +A._2 +A._2.__2 (A._1 A._1.__1)',
      'aside: ~A._2.__2 ~A._2 ~A +aside (A._1 A._1.__1 A A._2 A._2.__2)',
      'A._2.__2: ^A ^A._2 ^A._2.__2 -aside (A._1 A._1.__1)',
      'A._1: ~A._2.__2 ~A._2 ^A._1 -A._1.__1 (A._2 A._2.__2)',
      'A._2.__2: ~A._1 ^A._2 ^A._2.__2 (A._1)',
      'A._1.__1: ~A._2.__2 ~A._2 ^A._1 +A._1.__1 (A._2 A._2.__2)',
      'aside: ~A._1.__1 ~A._1 ~A +aside (A._2 A._2.__2 A A._1 A._1.__1)',
      'A._1.__2: ^A ^A._1 -A._1.__1 -aside +A._1.__2 (A._2 A._2.__2)',
    ],
  ),
  sticky(
    'ui-router option reload: true and reload: [state ref] should be respected',
    tree(SIMPLE),
    [
      'A._1: +A +A._1',
      'A._2.__1: ~A._1 +A._2 +A._2.__1 (A._1)',
      'A._1: ~A._2.__1 ~A._2 ^A._1 (A._2 A._2.__1)',
      [
        'A._2.__1: ~A._1 ^A._2 -A._2.__1 +A._2.__1 (A._1)',
        { reload: 'A._2.__1' },
      ],
      ['A._1: -A._2.__1 -A._2 -A._1 -A +A +A._1', { reload: true }],
    ],
  ),
  sticky(
    '$stickyStates.exitSticky() should exit the inactive state, throw for an unknown or a non-inactive one, and reset all if passed no arguments',
    tree(SIMPLE),
    [
      'A._1: +A +A._1',
      'A._2: ~A._1 +A._2 (A._1)',
      'exit A.UNKNOWN: Error: State not found: A.UNKNOWN (A._1)',
      'exit A._2: Error: State not inactive: A.A._2 (A._1)',
      'exit A._1: -A._1',
      'A._3: ~A._2 +A._3 (A._2)',
      'A._1: ~A._3 +A._1 (A._2 A._3)',
      'exit: -A._2 -A._3',
    ],
  ),
  sticky(
    '$state.go `exitSticky` option should exit an inactive state while activating another, and the active one after transitioning elsewhere',
    tree(SIMPLE),
    [
      'A._1: +A +A._1',
      'A._2: ~A._1 +A._2 (A._1)',
      ['A._3: ~A._2 -A._1 +A._3 (A._2)', { exitSticky: 'A._1' }],
      ['A._1: -A._2 -A._3 +A._1', { exitSticky: ['A._3', 'A._2'] }],
    ],
  ),
  sticky(
    'transitions with dynamic parameters should update dynamic parameter values when reactivating and when retaining a state',
    tree('stateA stateB*', {
      stateB: { url: '/b?paramB', params: { paramB: { dynamic: true } } },
    }),
    [
      ['stateB: +stateB "1"', { params: { paramB: '1' } }],
      'stateA: ~stateB +stateA (stateB)',
      ['stateB: ^stateB -stateA "2"', { params: { paramB: '2' } }],
      ['stateB: "3"', { params: { paramB: '3' } }],
    ],
  ),
];

const hooks: CoreSpecCase = {
  label:
    'transition hooks should fire for the matching states: onInactivate and onReactivate, on the service and on a transition',
  states: tree(SIMPLE),
  async run(router, trace, { StickyStatesPlugin }) {
    const { transitionService, stateService } = router;
    router.plugin(StickyStatesPlugin);

    transitionService.onInactivate({ inactivating: 'A._1' }, (_, { name }) =>
      trace.log('inactivate', name),
    );
    transitionService.onReactivate({}, (_, { name }) =>
      trace.log('reactivate', name),
    );
    transitionService.onBefore({ reactivating: 'A._1' }, (transition) => {
      // SAFETY: a transition has each event's method; the plugin types only the service's.
      const own = transition as typeof transition &
        Pick<typeof transitionService, 'onReactivate'>;

      own.onReactivate({ to: 'A._1' }, (_, { name }) => trace.log('own', name));
    });

    for (const name of ['A._1', 'A._2', 'A._1', 'A._2'])
      await stateService.go(name);
  },
  expected: [
    'inactivate "A._1"',
    'own "A._1"',
    'reactivate "A._1"',
    'inactivate "A._1"',
    'reactivate "A._2"',
  ],
};

// Not in upstream's suite: the path a view config factory gets.
const viewPaths: CoreSpecCase = {
  label: 'gives a view entered under a reactivated state its whole path',
  async run(router, trace, { StickyStatesPlugin }) {
    const { stateRegistry, stateService, viewService } = router;
    router.plugin(StickyStatesPlugin);
    stateRegistry.decorator('views', () => ({ main: { $type: 'test' } }));
    viewService._pluginapi._viewConfigFactory('test', (path, viewDecl) => {
      trace.log('path', path.map(({ state }) => state.name).join(' > '));

      const config: ViewConfig = {
        $id: 0,
        path,
        viewDecl,
        loaded: true,
        load: () => Promise.resolve(config),
      };

      return config;
    });

    for (const state of tree('P* P.C other')) stateRegistry.register(state);

    for (const name of ['P', 'other', 'P.C']) await stateService.go(name);
  },
  expected: ['path " > P"', 'path " > other"', 'path " > P > P.C"'],
  diverges: {
    why: '#3049',
    trace: ['path " > P"', 'path " > other"', 'path " > P"'],
  },
};

// Not in upstream's suite: a path of the last state alone that a plugin defines and never sets.
const unsetPath: CoreSpecCase = {
  label: 'runs a hook on a last-state path that nothing sets',
  async run({ stateRegistry, stateService, transitionService }, trace) {
    const api = transitionService._pluginapi;
    api._definePathType('unset', TransitionHookScope.TRANSITION);
    const { unset } = api._getPathTypes();
    api._defineEvent('onUnset', TransitionHookPhase.RUN, 250, unset);

    // SAFETY: _defineEvent() adds the registration method.
    const { onUnset } = transitionService as typeof transitionService & {
      onUnset: typeof transitionService.onStart;
    };

    onUnset({}, () => trace.log('ran'));
    stateRegistry.register({ name: 'a' });
    await stateService.go('a');
    trace.log('went');
  },
  expected: ['ran', 'went'],
  // Core's list for the path holds one `undefined` node; the runtime's is empty.
  diverges: {
    why: '#3050',
    trace: ['went'],
  },
};

export const stickySpecs: readonly CoreSpec[] = [
  {
    spec: 'stickySpec (@uirouter/sticky-states)',
    cases: [...cases, hooks, viewPaths, unsetPath],
  },
];
