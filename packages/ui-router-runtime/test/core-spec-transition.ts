// Ported from @uirouter/core 6.1.2 (MIT, Copyright (c) 2013-2015 The AngularUI Team, Karsten Sperling) — test/transitionSpec.ts, hooksSpec.ts, viewServiceSpec.ts, https://github.com/ui-router/core
import type {
  ActiveUIView,
  HookMatchCriteria,
  RedirectToResult,
  Rejection,
  StateDeclaration,
  StateService,
  UIRouter,
} from '@uirouter/core';

import { delay, makeTransition, names } from './core-spec-engine.ts';
import type {
  CoreSpec,
  UnrecordedCase,
  CoreSpecEngine,
} from './core-spec-engine.ts';
import { settle } from './engine-router.ts';
import type { CaseTrace } from './engine-router.ts';

/* oxlint-disable typescript/no-deprecated, typescript/no-unsafe-call, typescript/no-unsafe-member-access, typescript/use-unknown-in-catch-callback-variable -- the ported cases cover core's whole surface: its `any` values, `Function` deregisters, rejections and deprecated members */
/* oxlint-disable anti-slop/no-chained-type-assertions -- some cases pass what core accepts but its types leave out */

const TREE: StateDeclaration[] = [
  { name: 'first' },
  { name: 'second' },
  { name: 'third' },
  { name: 'A' },
  { name: 'B', parent: 'A' },
  { name: 'C', parent: 'B' },
  { name: 'D', parent: 'C' },
  { name: 'E', parent: 'B' },
  { name: 'F', parent: 'E' },
  { name: 'G', parent: 'A' },
  { name: 'H', parent: 'G' },
  { name: 'I', parent: 'H' },
];

const runs = async (
  router: UIRouter,
  trace: CaseTrace,
  engine: CoreSpecEngine,
  moves: [from: string, to: string][],
) => {
  for (const [from, to] of moves)
    await trace.outcome(
      `${from || '(root)'}->${to}`,
      makeTransition(router, engine, from, to).run(),
    );
};

const failure = (trace: CaseTrace, label: string, promise: Promise<unknown>) =>
  promise.then(
    () => trace.log(label, 'resolved'),
    ({ type, message, detail, redirected }: Rejection) =>
      trace.log(label, type, message, String(detail), redirected),
  );

const stateHookCase = (
  label: string,
  hook: 'onEnter' | 'onExit',
  criteria: HookMatchCriteria[],
  moves: [from: string, to: string][],
): UnrecordedCase => ({
  label: `service async event hooks: .${hook}() ${label}`,
  states: TREE,
  async run(router, trace, engine) {
    for (const [index, each] of criteria.entries())
      router.transitionService[hook](each, (trans, state, ...rest) => {
        trace.log(
          `hook ${index}`,
          state.name,
          trans.from().name,
          trans.to().name,
          // SAFETY: core types no further argument.
          (rest as unknown[]).length,
        );
      });

    await runs(router, trace, engine, moves);
  },
});

const failingEvent = (
  label: string,
  event: 'onBefore' | 'onStart' | 'onEnter',
  returns: () => false,
): UnrecordedCase => ({
  label: `service async event hooks: .onError() should be called if ${label}`,
  states: TREE,
  async run(router, trace, engine) {
    const { transitionService } = router;
    transitionService[event](
      event === 'onEnter' ? { from: 'A', entering: 'C' } : {},
      returns,
    );
    transitionService.onError({}, (trans) =>
      trace.log(
        'error',
        trans.to().name,
        trans.error().type,
        String(trans.error().detail),
      ),
    );
    await runs(router, trace, engine, [['A', 'D']]);
  },
});

const oops = (): false => {
  throw new Error('oops!');
};

const invokeLimit = (limit: number): UnrecordedCase => ({
  label: `service async event hooks: should be invoked only ${limit} time(s) if invokeLimit is ${limit}`,
  states: TREE,
  async run(router, trace, engine) {
    router.transitionService.onStart(
      {},
      (trans) => trace.log('start', trans.to().name),
      { invokeLimit: limit },
    );
    await runs(router, trace, engine, [
      ['A', 'D'],
      ['D', 'A'],
      ['A', 'D'],
    ]);
  },
});

const REDIRECTS: StateDeclaration[] = [
  { name: 'urlRedirect', url: '/urlRedirect', redirectTo: 'redirectTarget' },
  { name: 'requiresAuth', url: '/requiresAuth' },
  { name: 'redirectTarget', url: '/redirectTarget' },
  { name: 'queryparam', url: '/?param' },
];

/** Logs each url the location service is asked to write. */
const traceWrites = ({ locationService }: UIRouter, trace: CaseTrace) => {
  const write = locationService.url;

  locationService.url = function (...args) {
    if (args[0] !== undefined) trace.log('write', args[0], Boolean(args[1]));

    return write.apply(this, args);
  };
};

const PARAM_STATES: StateDeclaration[] = [
  { name: 'stateA', url: '/stateA/:param1/:param2' },
  { name: 'stateB', url: '/stateB/:param3' },
  { name: 'stateB.nest', url: '/nest/:param4' },
];

const paramsChanged = (
  label: string,
  from: [string, Record<string, string>],
  to: [string, Record<string, string>],
): UnrecordedCase => ({
  label: `paramsChanged() should contain ${label}`,
  states: PARAM_STATES,
  async run({ stateService }, trace) {
    await stateService.go(...from);
    const promise = stateService.go(...to);
    await promise;
    trace.log(
      'changed',
      Object.entries(promise.transition.paramsChanged())
        .map(([key, value]) => `${key}=${value}`)
        .sort(),
    );
  },
});

const inheritCase = (
  label: string,
  state: StateDeclaration,
  moves: Record<string, string | undefined>[],
): UnrecordedCase => ({
  label: `inherited params ${label}`,
  async run({ stateRegistry, stateService, urlService }, trace) {
    const type = {
      encode: (value: string) => value,
      decode: (value: string) => value,
      is: () => true,
      equals: (a: string, b: string) => a === b,
      pattern: /.*/,
      raw: false,
    };

    urlService.config.type('inherit', { ...type, inherit: true });
    urlService.config.type('noinherit', { ...type, inherit: false });
    stateRegistry.register(state);

    for (const params of moves) {
      await stateService.go(`${state.name}`, params);
      trace.where();
    }
  },
});

const transition: CoreSpec = {
  spec: 'transitionSpec',
  cases: [
    {
      label:
        'service async event hooks: $transition$.promise should resolve on success, and reject on error in any hook',
      states: TREE,
      async run(router, trace, engine) {
        const { transitionService } = router;
        transitionService.onBefore({ to: 'second' }, oops);
        transitionService.onStart({ to: 'third' }, oops);

        for (const name of ['first', 'second', 'third']) {
          const trans = makeTransition(router, engine, '', name);
          const settled = failure(trace, `${name} promise`, trans.promise);
          await failure(trace, `${name} run`, trans.run());
          await settled;
        }
      },
      expected: [
        'first promise "resolved"',
        'first run "resolved"',
        'second promise 6 "The transition errored" "Error: oops!" undefined',
        'second run 6 "The transition errored" "Error: oops!" undefined',
        'third promise 6 "The transition errored" "Error: oops!" undefined',
        'third run 6 "The transition errored" "Error: oops!" undefined',
      ],
    },
    {
      label:
        'service async event hooks: should reject transitions that are superseded by a new transition',
      states: [...TREE, { name: 'slow', resolve: { foo: () => delay(20) } }],
      async run({ stateService, transitionService }, trace) {
        transitionService.onBefore({}, (trans) => {
          void trace.outcome(trans.to().name ?? '', trans.promise);
        });
        stateService.go('slow').catch(() => undefined);
        await delay(5);
        await stateService.go('A');
        await delay(30);
        trace.where();
      },
      expected: [
        'A resolved "A"',
        'slow rejected SUPERSEDED',
        'defaultErrorHandler SUPERSEDED',
        'at A {"#":null} ',
      ],
    },
    {
      label:
        'service async event hooks: .onCreate() should pass the transition, run in priority order and ignore return values',
      states: TREE,
      async run(router, trace, engine) {
        for (const priority of [2, 3, 1])
          router.transitionService.onCreate(
            {},
            (trans) => {
              trace.log(`${priority}`, trans.from().name, trans.to().name);

              // SAFETY: a value core's onCreate type rules out, which it ignores.
              return false as unknown as void;
            },
            { priority },
          );

        const trans = makeTransition(router, engine, 'first', 'second');
        trace.log('created');
        await trace.outcome('run', trans.run());
      },
      expected: [
        '3 "first" "second"',
        '2 "first" "second"',
        '1 "first" "second"',
        'created',
        'run resolved "second"',
      ],
    },
    {
      label: 'service async event hooks: .onCreate() should fail on error',
      states: TREE,
      run(router, trace, engine) {
        router.transitionService.onCreate({}, oops);
        trace.attempt('create', () =>
          makeTransition(router, engine, 'first', 'second'),
        );
      },
      expected: ['create threw ERROR'],
    },
    {
      label:
        'service async event hooks: .onBefore() should stop running remaining hooks when synchronous result throws or returns false|TargetState',
      states: TREE,
      async run(router, trace, engine) {
        const { stateService, transitionService } = router;
        transitionService.onBefore({}, (trans) =>
          trace.log('last hook', trans.to().name),
        );
        transitionService.onBefore({ to: 'first' }, oops, { priority: 1 });
        transitionService.onBefore({ to: 'second' }, () => false, {
          priority: 3,
        });
        transitionService.onBefore(
          { to: 'third' },
          () => stateService.target('A'),
          { priority: 2 },
        );
        await runs(router, trace, engine, [
          ['A', 'first'],
          ['A', 'second'],
          ['A', 'third'],
          ['A', 'B'],
        ]);
      },
      expected: [
        'A->first rejected ERROR',
        'A->second rejected ABORTED Hook aborted transition',
        'A->third rejected SUPERSEDED A {}',
        'last hook "B"',
        'A->B resolved "B"',
      ],
    },
    {
      label:
        'service async event hooks: .onStart() should get Transition as an argument, and a null state',
      states: TREE,
      async run(router, trace, engine) {
        const hook = (...args: unknown[]) =>
          trace.log(
            'args',
            args.length,
            args[0] instanceof engine.classes.Transition,
            args[1],
          );

        router.transitionService.onStart({ from: 'first', to: 'third' }, hook);
        await runs(router, trace, engine, [
          ['first', 'second'],
          ['first', 'third'],
        ]);
      },
      expected: [
        'first->second resolved "second"',
        'args 2 true null',
        'first->third resolved "third"',
      ],
    },
    {
      ...stateHookCase(
        'should be called on only states being entered',
        'onEnter',
        [{ entering: '**' }],
        [
          ['', 'D'],
          ['B', 'D'],
          ['H', 'D'],
        ],
      ),
      expected: [
        'hook 0 "A" "" "D" 0',
        'hook 0 "B" "" "D" 0',
        'hook 0 "C" "" "D" 0',
        'hook 0 "D" "" "D" 0',
        '(root)->D resolved "D"',
        'hook 0 "C" "B" "D" 0',
        'hook 0 "D" "B" "D" 0',
        'B->D resolved "D"',
        'hook 0 "B" "H" "D" 0',
        'hook 0 "C" "H" "D" 0',
        'hook 0 "D" "H" "D" 0',
        'H->D resolved "D"',
      ],
    },
    {
      ...stateHookCase(
        'should be called only when from state matches and the state being enter matches to',
        'onEnter',
        [
          { from: '*', entering: 'C' },
          { from: 'B', entering: 'C' },
        ],
        [
          ['A', 'D'],
          ['B', 'D'],
        ],
      ),
      expected: [
        'hook 0 "C" "A" "D" 0',
        'A->D resolved "D"',
        'hook 0 "C" "B" "D" 0',
        'hook 1 "C" "B" "D" 0',
        'B->D resolved "D"',
      ],
    },
    {
      ...stateHookCase(
        'should be called on only states being exited',
        'onExit',
        [{ exiting: '**' }],
        [
          ['D', 'B'],
          ['H', 'D'],
        ],
      ),
      expected: [
        'hook 0 "D" "D" "B" 0',
        'hook 0 "C" "D" "B" 0',
        'D->B resolved "B"',
        'hook 0 "H" "H" "D" 0',
        'hook 0 "G" "H" "D" 0',
        'H->D resolved "D"',
      ],
    },
    {
      ...stateHookCase(
        'should be called only when the to state matches and the state being exited matches the from state',
        'onExit',
        [
          { exiting: 'D', to: '*' },
          { exiting: 'D', to: 'C' },
        ],
        [
          ['D', 'B'],
          ['D', 'C'],
        ],
      ),
      expected: [
        'hook 0 "D" "D" "B" 0',
        'D->B resolved "B"',
        'hook 0 "D" "D" "C" 0',
        'hook 1 "D" "D" "C" 0',
        'D->C resolved "C"',
      ],
    },
    {
      label:
        'service async event hooks: .onExit() should inject resolve values from the exited state',
      states: [
        ...TREE,
        {
          name: 'design',
          resolve: { cc: () => 'cc resolve' },
          data: 'exited',
        },
      ],
      async run({ stateService, transitionService }, trace) {
        transitionService.onExit({ exiting: 'design' }, (trans, state) =>
          trace.log(
            'exit',
            state.name,
            trans.injector(undefined, 'from').get('cc'),
          ),
        );
        await stateService.go('design');
        await stateService.go('A');
      },
      expected: ['exit "design" "cc resolve"'],
    },
    {
      label:
        'service async event hooks: .onSuccess() should only be called if the transition succeeds, all of them even when callbacks fail',
      states: TREE,
      async run(router, trace, engine) {
        const { stateService, transitionService } = router;
        transitionService.onEnter({ from: 'A', entering: 'C' }, () => false);
        transitionService.onSuccess({}, () => false);
        transitionService.onSuccess({}, () => stateService.target('A'));
        transitionService.onSuccess({}, oops);
        transitionService.onSuccess({}, (trans) =>
          trace.log('success', trans.to().name),
        );
        await runs(router, trace, engine, [
          ['A', 'C'],
          ['B', 'C'],
        ]);
        trace.log('at', stateService.current.name);
      },
      expected: [
        'A->C rejected ABORTED Hook aborted transition',
        'defaultErrorHandler ERROR',
        'success "C"',
        'B->C resolved "C"',
        'at "C"',
      ],
    },
    {
      ...failingEvent('the transition aborts.', 'onEnter', () => false),
      expected: [
        'error "D" 3 "Hook aborted transition"',
        'A->D rejected ABORTED Hook aborted transition',
      ],
    },
    {
      ...failingEvent('any part of the transition fails.', 'onEnter', oops),
      expected: ['error "D" 6 "Error: oops!"', 'A->D rejected ERROR'],
    },
    {
      ...failingEvent('an onBefore hook fails.', 'onBefore', oops),
      expected: ['error "D" 6 "Error: oops!"', 'A->D rejected ERROR'],
    },
    {
      ...failingEvent('an onStart hook fails.', 'onStart', oops),
      expected: ['error "D" 6 "Error: oops!"', 'A->D rejected ERROR'],
    },
    {
      label:
        'service async event hooks: .onError() should be called for only handlers matching the transition.',
      states: TREE,
      async run(router, trace, engine) {
        const { transitionService } = router;
        transitionService.onEnter({ from: 'A', entering: 'C' }, oops);

        for (const [from, to] of [
          ['*', '*'],
          ['A', 'C'],
          ['A', 'D'],
        ])
          transitionService.onError({ from, to }, () =>
            trace.log(`error ${from} ${to}`),
          );

        await runs(router, trace, engine, [['A', 'D']]);
      },
      expected: ['error * *', 'error A D', 'A->D rejected ERROR'],
    },
    {
      label:
        'service async event hooks: .onError() should call all error handlers when transition fails.',
      states: TREE,
      async run(router, trace, engine) {
        const { transitionService } = router;
        transitionService.onStart({}, () => false);
        transitionService.onError({}, () => {
          trace.log('1');

          return false;
        });
        transitionService.onError({}, () => {
          trace.log('2');
          oops();
        });
        transitionService.onError({}, () => trace.log('3'));
        await runs(router, trace, engine, [['B', 'C']]);
      },
      expected: [
        '1',
        '2',
        'defaultErrorHandler ERROR',
        '3',
        'B->C rejected ABORTED Hook aborted transition',
      ],
    },
    {
      label:
        "service async event hooks: return value of 'false' should reject the transition with ABORT status",
      states: TREE,
      async run(router, trace, engine) {
        const { transitionService } = router;
        transitionService.onEnter({}, (_trans, state) =>
          trace.log('enter', state.name),
        );
        transitionService.onEnter({ entering: 'C' }, () => false);
        const trans = makeTransition(router, engine, '', 'D');
        await failure(trace, 'run', trans.run());
        trace.log('success', trans.success, trans.valid(), trans.error().type);
      },
      expected: [
        'enter "A"',
        'enter "B"',
        'enter "C"',
        'run 3 "The transition has been aborted" "Hook aborted transition" undefined',
        'success false true 3',
      ],
    },
    {
      label:
        'service async event hooks: return value of type Transition should abort the transition with SUPERSEDED status',
      states: TREE,
      async run(router, trace, engine) {
        const { stateService, transitionService } = router;
        transitionService.onEnter({}, (_trans, state) =>
          trace.log('enter', state.name),
        );
        transitionService.onEnter({ entering: 'C' }, () =>
          stateService.target('B'),
        );
        await makeTransition(router, engine, 'A', 'D')
          .run()
          .catch(({ type, detail, redirected }: Rejection) =>
            trace.log('rejected', type, detail.name(), redirected),
          );
      },
      expected: ['enter "B"', 'enter "C"', 'rejected 2 "B" true'],
    },
    {
      label:
        'service async event hooks: hooks which start a new transition should cause the old transition to be rejected.',
      states: TREE,
      async run({ stateService, transitionService }, trace) {
        await stateService.go('A');
        transitionService.onEnter({}, (_trans, state) =>
          trace.log('enter', state.name),
        );
        transitionService.onEnter({ entering: 'C' }, () => {
          void trace.outcome('G', stateService.go('G'));
        });
        await stateService.go('D').catch(({ type, detail }: Rejection) => {
          trace.log('rejected', type, detail.from().name, detail.to().name);
        });
        await settle();
        trace.where();
      },
      expected: [
        'enter "B"',
        'enter "C"',
        'defaultErrorHandler SUPERSEDED',
        'enter "G"',
        'rejected 2 "A" "G"',
        'G resolved "G"',
        'at G {"#":null} ',
      ],
    },
    {
      label:
        'service async event hooks: hooks which return a promise should resolve the promise before continuing',
      states: TREE,
      async run(router, trace, engine) {
        router.transitionService.onEnter({}, async (_trans, state) => {
          trace.log(`#${state.name}`);
          await delay(1);
          trace.log(`^${state.name}`);
        });
        await runs(router, trace, engine, [['A', 'D']]);
      },
      expected: ['#B', '^B', '#C', '^C', '#D', '^D', 'A->D resolved "D"'],
    },
    {
      label:
        'service async event hooks: hooks can add resolves to a $transition$ and they will be available to be injected in nested states and in onSuccess',
      states: TREE,
      async run(router, trace, engine) {
        const { transitionService } = router;
        transitionService.onEnter({ entering: 'B' }, (trans) => {
          trace.log('adding');
          trans.addResolvable(
            new engine.classes.Resolvable('added', async () => {
              trace.log('resolving');
              await delay(1);

              return 'resolvedval';
            }),
          );
        });
        transitionService.onEnter({ entering: 'C' }, (trans) =>
          trace.log('enter C', trans.injector().get('added')),
        );
        transitionService.onSuccess({}, (trans) =>
          trace.log('success', trans.injector().get('added')),
        );
        await runs(router, trace, engine, [
          ['A', 'D'],
          ['A', 'B'],
        ]);
      },
      expected: [
        'adding',
        'resolving',
        'enter C "resolvedval"',
        'success "resolvedval"',
        'A->D resolved "D"',
        'adding',
        'resolving',
        'success "resolvedval"',
        'A->B resolved "B"',
      ],
    },
    {
      label:
        'service async event hooks: should match "" (empty string) to root state only',
      states: TREE,
      async run({ stateService, transitionService }, trace) {
        transitionService.onBefore({ from: '', to: '**' }, (trans) =>
          trace.log('before', trans.from().name),
        );
        transitionService.onSuccess({ from: '', to: '**' }, (trans) =>
          trace.log('success', trans.from().name),
        );
        await stateService.go('A');
        await stateService.go('B');
      },
      expected: ['before ""', 'success ""'],
    },
    {
      ...invokeLimit(1),
      expected: [
        'start "D"',
        'A->D resolved "D"',
        'D->A resolved "A"',
        'A->D resolved "D"',
      ],
    },
    {
      ...invokeLimit(2),
      expected: [
        'start "D"',
        'A->D resolved "D"',
        'start "A"',
        'D->A resolved "A"',
        'A->D resolved "D"',
      ],
    },
    {
      label:
        'service redirected transition should not replace the current url when redirecting a state.go transition',
      states: REDIRECTS,
      async run(router, trace) {
        traceWrites(router, trace);
        await router.stateService.go('urlRedirect');
        trace.where();
      },
      expected: [
        'write "/redirectTarget" false',
        'at redirectTarget {"#":null} /redirectTarget',
      ],
    },
    {
      label:
        'service redirected transition should replace the current url when redirecting a url sync',
      states: REDIRECTS,
      async run(router, trace) {
        const { urlService } = router;
        urlService.listen();
        traceWrites(router, trace);
        urlService.url('/urlRedirect');
        await settle();
        trace.where();
      },
      expected: [
        'write "/urlRedirect" false',
        'write "/redirectTarget" true',
        'at redirectTarget {"#":null} /redirectTarget',
      ],
    },
    {
      label:
        'service redirected transition should replace the current url when redirecting a url sync transition, even if the redirect is ignored',
      states: REDIRECTS,
      async run(router, trace) {
        const { stateService, transitionService, urlService } = router;
        await stateService.go('queryparam');
        transitionService.onStart({}, (trans) => {
          if (trans.params().param === 'foo')
            return trans.targetState().withParams({ param: undefined });

          return undefined;
        });
        transitionService.onError({}, (trans) =>
          trace.log('error', trans.error().type),
        );
        urlService.listen();
        traceWrites(router, trace);
        urlService.url('/?param=foo');
        await settle();
        trace.where();
      },
      expected: [
        'write "/?param=foo" false',
        'error 2',
        'error 5',
        'write "/" true',
        'at queryparam {"#":null} /',
      ],
    },
    {
      label:
        'service redirected transition should not replace the current url when redirecting a url sync with { location: false }',
      states: REDIRECTS,
      async run(router, trace) {
        const { stateService, transitionService, urlService } = router;
        transitionService.onBefore({ to: 'requiresAuth' }, () =>
          stateService.target('redirectTarget', undefined, {
            location: false,
          }),
        );
        urlService.listen();
        traceWrites(router, trace);
        urlService.url('/requiresAuth');
        await settle();
        trace.where();
      },
      expected: [
        'write "/requiresAuth" false',
        'at redirectTarget {"#":null} /requiresAuth',
      ],
    },
    {
      label:
        'Transition() instance .entering and .exiting should return the path elements being entered and exited',
      states: TREE,
      run(router, trace, engine) {
        for (const [from, to] of [
          ['', 'D'],
          ['B', 'D'],
          ['D', 'C'],
          ['D', 'A'],
          ['F', 'I'],
        ] as const) {
          const trans = makeTransition(router, engine, from, to);
          trace.log(
            `${from}->${to}`,
            names(trans.entering()),
            names(trans.exiting()),
            names(trans.retained()),
          );
        }
      },
      expected: [
        '->D "A B C D" "" "(root)"',
        'B->D "C D" "" "(root) A B"',
        'D->C "" "D" "(root) A B C"',
        'D->A "" "D C B" "(root) A"',
        'F->I "G H I" "F E B" "(root) A"',
      ],
    },
    {
      label:
        'Transition() instance .is should match globs and match using functions',
      states: TREE,
      run(router, trace, engine) {
        const trans = makeTransition(router, engine, '', 'first');

        const named = (name: string) => (state?: { name: string }) =>
          state?.name === name;

        // SAFETY: core matches a list of globs, which its criterion type leaves out.
        const either = (...globs: string[]) => globs as unknown as string;

        const checks: HookMatchCriteria[] = [
          { to: 'first' },
          { from: '' },
          { to: either('first', 'second'), from: either('', 'third') },
          { to: 'first', from: '**' },
          { to: 'second' },
          { from: 'first' },
          { to: either('', 'third') },
          { to: '**', from: 'first' },
          { to: named('first'), from: named('') },
          { to: named('first'), from: '**' },
          { to: named('second') },
          { to: named('first'), from: named('second') },
        ];

        trace.log('is', ...checks.map((criteria) => trans.is(criteria)));
      },
      expected: [
        'is true true true true false false false false true true false false',
      ],
    },
    {
      ...inheritCase(
        'should inherit params when trans options `inherit: true`',
        { name: 'foo', url: '/:path?query1&query2' },
        [{ path: 'abc', query1: 'def', query2: 'ghi' }, { query2: 'jkl' }],
      ),
      expected: [
        'at foo {"#":null,"path":"abc","query1":"def","query2":"ghi"} /abc?query1=def&query2=ghi',
        'at foo {"#":null,"path":"abc","query1":"def","query2":"jkl"} /abc?query1=def&query2=jkl',
      ],
    },
    {
      ...inheritCase(
        'should not inherit params when param declaration has inherit: false',
        {
          name: 'foo',
          url: '/:path?query1&query2',
          params: { query1: { inherit: false, value: null } },
        },
        [{ path: 'abc', query1: 'def', query2: 'ghi' }, { query2: 'jkl' }],
      ),
      expected: [
        'at foo {"#":null,"path":"abc","query1":"def","query2":"ghi"} /abc?query1=def&query2=ghi',
        'at foo {"#":null,"path":"abc","query1":null,"query2":"jkl"} /abc?query2=jkl',
      ],
    },
    {
      ...inheritCase(
        'should not inherit previous params when new params are passed',
        { name: 'foo', url: '?fooParam' },
        [{ fooParam: 'abc' }, { fooParam: undefined }],
      ),
      expected: [
        'at foo {"#":null,"fooParam":"abc"} ?fooParam=abc',
        'at foo {"#":null} ',
      ],
    },
    {
      ...inheritCase(
        'should not inherit params whose type has inherit: false',
        { name: 'foo', url: '/?{query1:inherit}&{query2:noinherit}' },
        [{ query1: 'abc', query2: 'def' }, {}],
      ),
      expected: [
        'at foo {"#":null,"query1":"abc","query2":"def"} /?query1=abc&query2=def',
        'at foo {"#":null,"query1":"abc"} /?query1=abc',
      ],
    },
    {
      ...inheritCase(
        'should not inherit the "hash" param value',
        { name: 'foo', url: '/hash' },
        [{ '#': 'abc' }, {}],
      ),
      expected: ['at foo {"#":"abc"} /hash#abc', 'at foo {"#":null} /hash'],
    },
    {
      ...paramsChanged(
        'only changed param values',
        ['stateA', { param1: 'abc', param2: 'def' }],
        ['stateA', { param1: 'abc', param2: 'xyz' }],
      ),
      expected: ['changed ["param2=xyz"]'],
    },
    {
      ...paramsChanged(
        'new params values when switching states',
        ['stateB', { param3: '123' }],
        ['stateB.nest', { param3: '123', param4: '456' }],
      ),
      expected: ['changed ["param4=456"]'],
    },
    {
      ...paramsChanged(
        'removed params with `undefined` when switching states',
        ['stateB.nest', { param3: '123', param4: '456' }],
        ['stateB', {}],
      ),
      expected: ['changed ["param4=undefined"]'],
    },
    {
      ...paramsChanged(
        'added and removed params',
        ['stateB.nest', { param3: '123', param4: '456' }],
        ['stateA', { param1: 'abc', param2: 'def' }],
      ),
      expected: [
        'changed ["param1=abc","param2=def","param3=undefined","param4=undefined"]',
      ],
    },
    {
      label:
        'from previous transitions should get their Transition resolves cleaned up',
      states: [
        { name: 'A' },
        { name: 'resolve', resolve: { foo: () => 'Some data' } },
      ],
      async run({ stateService }, trace, { classes: { Transition } }) {
        const { transition: trans } = stateService.go('resolve');
        await trans.promise;
        trace.log('current', trans.injector().get(Transition) === trans);
        await stateService.go('A');
        trace.log(
          'evicted',
          trans.injector().get(Transition),
          trans.injector().get('foo'),
        );
      },
      expected: ['current true', 'evicted null "Some data"'],
    },
  ],
};

const HOOK_TREE: StateDeclaration[] = [
  { name: 'AA', parent: 'A' },
  { name: 'AAA', parent: 'AA', url: '/:fooId', params: { fooId: '' } },
  { name: 'B' },
];

type RedirectTo = (
  stateService: StateService,
) => RedirectToResult | Promise<RedirectToResult>;

const later = <T>(value: T): Promise<T> => delay(1).then(() => value);

const redirectTo = (
  label: string,
  target: RedirectTo,
  asValue = false,
): UnrecordedCase => ({
  label: `redirectTo: ${label}`,
  states: HOOK_TREE,
  async run({ stateRegistry, stateService }, trace) {
    const value = target(stateService);
    stateRegistry.register({
      name: 'A',
      // SAFETY: a redirectTo of any form core takes, the promised ones included.
      redirectTo: (asValue
        ? value
        : () => target(stateService)) as StateDeclaration['redirectTo'],
    });
    await trace.outcome('go', stateService.go('A'));
    trace.log('params', stateService.params.fooId);
  },
});

const hooks: CoreSpec = {
  spec: 'hooksSpec',
  cases: [
    {
      ...redirectTo(
        'should redirect to a state by name from the redirectTo: string',
        () => 'AAA',
        true,
      ),
      expected: ['go resolved "AAA"', 'params ""'],
    },
    {
      ...redirectTo(
        'should redirect to a state and params by name from the redirectTo: object',
        () => ({ state: 'AAA', params: { fooId: 'abc' } }),
        true,
      ),
      expected: ['go resolved "AAA"', 'params "abc"'],
    },
    {
      ...redirectTo(
        'should redirect to a TargetState returned from the redirectTo: function',
        (stateService) => stateService.target('AAA'),
      ),
      expected: ['go resolved "AAA"', 'params ""'],
    },
    {
      ...redirectTo(
        'should redirect after waiting for a promise for a state name returned from the redirectTo: function',
        () => later('AAA'),
      ),
      expected: ['go resolved "AAA"', 'params ""'],
    },
    {
      ...redirectTo(
        'should redirect after waiting for a promise for a {state, params} returned from the redirectTo: function',
        () => later({ state: 'AAA', params: { fooId: 'FOO' } }),
      ),
      expected: ['go resolved "AAA"', 'params "FOO"'],
    },
    {
      ...redirectTo(
        'should redirect after waiting for a promise for a TargetState returned from the redirectTo: function',
        (stateService) => later(stateService.target('AAA')),
      ),
      expected: ['go resolved "AAA"', 'params ""'],
    },
    {
      ...redirectTo(
        'should not redirect if the redirectTo: function returns undefined',
        () => undefined,
      ),
      expected: ['go resolved "A"', 'params undefined'],
    },
    {
      ...redirectTo(
        'should not redirect if the redirectTo: function returns something other than a string, { state, params}, TargetState (or promise for)',
        // SAFETY: a value of none of core's types.
        () => later(12345 as unknown as string),
      ),
      expected: ['go resolved "A"', 'params undefined'],
    },
    {
      label:
        'onEnter: and onExit: should enter states from shallow to deep states, and exit them from deep to shallow',
      states: [{ name: 'A' }, ...HOOK_TREE],
      async run({ stateService, transitionService }, trace) {
        transitionService.onEnter({}, (_trans, state) =>
          trace.log('enter', state.name),
        );
        transitionService.onExit({}, (_trans, state) =>
          trace.log('exit', state.name),
        );

        for (const name of ['B', 'AAA', 'B']) await stateService.go(name);
      },
      expected: [
        'enter "B"',
        'exit "B"',
        'enter "A"',
        'enter "AA"',
        'enter "AAA"',
        'exit "AAA"',
        'exit "AA"',
        'exit "A"',
        'enter "B"',
      ],
    },
    {
      label: 'should not run a hook after the router is stopped',
      states: HOOK_TREE,
      async run(router, trace) {
        router.transitionService.onSuccess({}, () => trace.log('called'));

        const outcome = router.stateService
          .go('B')
          .catch(({ type, detail }: Rejection) =>
            trace.log('rejected', type, String(detail).includes('disposed')),
          );

        router.dispose();
        await outcome;
      },
      expected: ['rejected 3 true'],
    },
    {
      label: 'should not process a hook result after the router is stopped',
      states: [{ name: 'A' }, ...HOOK_TREE],
      async run(router, trace) {
        const { stateService, transitionService } = router;
        transitionService.onEnter({}, async () => {
          trace.log('called');
          await delay(10);

          return stateService.target('B');
        });

        const outcome = stateService
          .go('A')
          .catch(({ type, detail }: Rejection) =>
            trace.log('rejected', type, String(detail).includes('disposed')),
          );

        await delay(2);
        router.dispose();
        await outcome;
      },
      expected: ['called', 'rejected 3 true'],
    },
  ],
};

const uiView = (id: number): ActiveUIView => ({
  $type: 'test',
  id,
  name: '$default',
  fqn: '$default',
  // SAFETY: core's own spec registers a view with no config.
  config: null as unknown as ActiveUIView['config'],
  // SAFETY: as above, with no context.
  creationContext: undefined as unknown as ActiveUIView['creationContext'],
  configUpdated: () => undefined,
});

const views: CoreSpec = {
  spec: 'viewServiceSpec',
  cases: [
    {
      label:
        'registerUIView should track a ui-view and return a deregistration function',
      run({ viewService }, trace) {
        const view = uiView(0);
        trace.log('available', viewService.available().length);
        const off = viewService.registerUIView(view);
        trace.log('available', viewService.available().length);
        trace.log('active', viewService.active().length);
        off();
        trace.log('available', viewService.available().length);
      },
      expected: ['available 0', 'available 1', 'active 0', 'available 0'],
    },
    {
      label: '_pluginapi._registeredUIView should return a ui-view from an id',
      run({ $id, viewService }, trace) {
        const view = uiView(7);
        viewService.registerUIView(view);

        const find = (id: string) =>
          viewService._pluginapi._registeredUIView(id);

        trace.log('found', find(`${$id}.7`) === view, find(`${$id}.8`));
      },
      expected: ['found true undefined'],
    },
    {
      label:
        'onSync calls the listener during sync() with tuples for all registered uiviews, until deregistered',
      run({ viewService }, trace) {
        const off = viewService._pluginapi._onSync((tuples) =>
          trace.log(
            'sync',
            tuples.map(({ uiView: { id }, viewConfig }) => [
              id,
              viewConfig === undefined,
            ]),
          ),
        );

        viewService.sync();
        viewService.registerUIView(uiView(1));
        viewService.registerUIView(uiView(2));
        viewService.sync();
        off();
        viewService.sync();
      },
      expected: [
        'sync []',
        'sync [[1,true]]',
        'sync [[1,true],[2,true]]',
        'sync [[1,true],[2,true]]',
      ],
    },
  ],
};

export const transitionSpecs: readonly CoreSpec[] = [transition, hooks, views];
