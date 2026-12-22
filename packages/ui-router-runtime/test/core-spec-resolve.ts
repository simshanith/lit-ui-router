// Ported from @uirouter/core 6.1.2 (MIT, Copyright (c) 2013-2015 The AngularUI Team, Karsten Sperling) — test/resolveSpec.ts, https://github.com/ui-router/core
import type {
  PathNode,
  ResolveContext,
  ResolvePolicy,
  StateDeclaration,
  UIRouter,
} from '@uirouter/core';

import type {
  CoreSpec,
  UnrecordedCase,
  CoreSpecEngine,
} from './core-spec-engine.ts';
import { delay } from './core-spec-engine.ts';
import type { CaseTrace } from './engine-router.ts';

/* oxlint-disable typescript/no-unsafe-call -- core types a deregister function as `Function` */

const STATES: StateDeclaration[] = [
  { name: 'A', resolve: { _A: () => 'A', _A2: () => 'A2' } },
  { name: 'B', parent: 'A', resolve: { _B: () => 'B', _B2: () => 'B2' } },
  {
    name: 'C',
    parent: 'B',
    resolve: {
      _C: (_A: string, _B: string) => `${_A}${_B}C`,
      _C2: () => 'C2',
    },
  },
  {
    name: 'D',
    parent: 'C',
    resolve: { _D: (_D2: string) => `D1${_D2}`, _D2: () => 'D2' },
  },
  { name: 'E', parent: 'A', resolve: { _E: () => 'E' } },
  {
    name: 'F',
    parent: 'E',
    resolve: { _E: () => '_E', _F: (_E: string) => `${_E}F` },
  },
  { name: 'G', parent: 'A', resolve: { _G: () => 'G' } },
  {
    name: 'H',
    parent: 'G',
    resolve: { _G: (_G: string) => `${_G}_G`, _H: (_G: string) => `${_G}H` },
  },
  { name: 'I', parent: 'A', resolve: { _I: (_I: string) => `${_I}I` } },
];

/** The J branch, whose resolves log each run. */
const counted = (trace: CaseTrace): StateDeclaration[] => {
  const ran = (value: string) => {
    trace.log('ran', value);

    return value;
  };

  return [
    {
      name: 'J',
      resolve: {
        _J: () => ran('J'),
        _J2: (_J: string) => ran(`${_J}J2`),
      },
      // SAFETY: core reads a policy per token, which its types leave out.
      resolvePolicy: { _J: { when: 'EAGER' } } as ResolvePolicy,
    },
    {
      name: 'K',
      parent: 'J',
      resolve: { _K: (_J2: string) => ran(`${_J2}K`) },
    },
    { name: 'L', parent: 'K', resolve: { _L: (_K: string) => ran(`${_K}L`) } },
    {
      name: 'N',
      parent: 'J',
      resolve: [
        {
          token: '_N',
          resolveFn: (_J: string) => `${_J}N`,
          deps: ['_J'],
          policy: { when: 'EAGER' },
        },
        { token: '_N2', resolveFn: (_J: string) => `${_J}N2`, deps: ['_J'] },
      ],
    },
  ];
};

// A class can be a token, as Transition is.
const isOwn = (token: string | (() => void)): boolean =>
  String(token).startsWith('_');

const traceData = (context: ResolveContext, trace: CaseTrace, label: string) =>
  trace.log(
    label,
    context
      .getTokens()
      .filter(isOwn)
      .map((token) => context.getResolvable(token))
      .filter(({ resolved }) => resolved)
      .map(({ token, data }) => `${String(token)}=${String(data)}`)
      .sort(),
  );

/** The path of the named states, as a transition into the last of them builds it. */
const pathTo = async (
  { stateService, transitionService }: UIRouter,
  name: string,
): Promise<PathNode[]> => {
  let path: PathNode[] = [];

  const off = transitionService.onBefore({}, (trans) => {
    path = trans.treeChanges('to');

    return false;
  });

  await stateService.go(name).catch(() => undefined);
  off();

  return path;
};

const contextCase = (
  label: string,
  name: string,
  act: (context: ResolveContext, trace: CaseTrace) => void | Promise<void>,
): UnrecordedCase => ({
  label,
  states: STATES,
  async run(router, trace, { classes }) {
    for (const state of counted(trace)) router.stateRegistry.register(state);

    const context = new classes.ResolveContext(await pathTo(router, name));
    await act(context, trace);
  },
});

const invoke = (
  { classes }: CoreSpecEngine,
  context: ResolveContext,
  token: string,
): Promise<string> =>
  new classes.Resolvable('', (value: string) => value, [token]).get(context);

const nowait: StateDeclaration = {
  name: 'nowait',
  resolve: [
    {
      token: 'nowait',
      policy: { async: 'NOWAIT' },
      resolveFn: () => delay(5).then(() => 'foobar'),
    },
    {
      token: 'wait',
      policy: { async: 'WAIT' },
      resolveFn: () => delay(1).then(() => 'should wait'),
    },
  ],
};

const resolves: CoreSpec = {
  spec: 'resolveSpec',
  cases: [
    {
      ...contextCase(
        'Path.getResolvables should return Resolvables from the deepest element and all ancestors',
        'C',
        (context, trace) => {
          // SAFETY: the declared tokens are strings.
          const tokens = context.getTokens().filter(isOwn) as string[];
          trace.log('tokens', tokens.sort());
        },
      ),
      expected: ['tokens ["_A","_A2","_B","_B2","_C","_C2"]'],
    },
    {
      ...contextCase(
        'Path.resolvePath() should resolve all resolves in a Path',
        'B',
        async (context, trace) => {
          await context.resolvePath();
          traceData(context, trace, 'data');
        },
      ),
      expected: ['data ["_A2=A2","_A=A","_B2=B2","_B=B"]'],
    },
    {
      ...contextCase(
        'Path.resolvePath() should resolve only eager resolves when run with "eager" policy',
        'N',
        async (context, trace) => {
          await context.resolvePath('EAGER');
          traceData(context, trace, 'data');
        },
      ),
      expected: ['ran "J"', 'data ["_J=J","_N=JN"]'],
    },
    {
      ...contextCase(
        'Path.resolvePath() should resolve lazy and eager resolves when run with "lazy" policy',
        'N',
        async (context, trace) => {
          await context.resolvePath('LAZY');
          traceData(context, trace, 'data');
        },
      ),
      expected: [
        'ran "J"',
        'ran "JJ2"',
        'data ["_J2=JJ2","_J=J","_N2=JN2","_N=JN"]',
      ],
    },
    {
      ...contextCase(
        'Resolvable.resolve() should resolve one Resolvable, and its deps',
        'C',
        async (context, trace) => {
          await context.getResolvable('_C').resolve(context);
          traceData(context, trace, 'data');
        },
      ),
      expected: ['data ["_A=A","_B=B","_C=ABC"]'],
    },
    {
      label:
        'PathElement.invokeLater() should resolve the required deps on demand',
      states: STATES,
      async run(router, trace, engine) {
        const context = new engine.classes.ResolveContext(
          await pathTo(router, 'D'),
        );

        for (const token of ['_C2', '_C', '_D']) {
          trace.log('value', await invoke(engine, context, token));
          traceData(context, trace, 'data');
        }
      },
      expected: [
        'value "C2"',
        'data ["_C2=C2"]',
        'value "ABC"',
        'data ["_A=A","_B=B","_C2=C2","_C=ABC"]',
        'value "D1D2"',
        'data ["_A=A","_B=B","_C2=C2","_C=ABC","_D2=D2","_D=D1D2"]',
      ],
    },
    {
      label:
        'invokeLater should Error if the onEnter dependency cannot be injected',
      states: STATES,
      async run(router, trace, engine) {
        const context = new engine.classes.ResolveContext(
          await pathTo(router, 'C'),
        );

        await trace.outcome('invoke', invoke(engine, context, '_D'));
      },
      expected: [
        'invoke rejected Error Could not find Dependency Injection token: "_D"',
      ],
    },
    {
      label:
        'Resolvables should allow PathElement to override parent deps Resolvables of the same name',
      states: STATES,
      async run(router, trace, engine) {
        const context = new engine.classes.ResolveContext(
          await pathTo(router, 'F'),
        );

        trace.log('value', await invoke(engine, context, '_F'));
      },
      expected: ['value "_EF"'],
    },
    {
      label:
        'Resolvables of a particular name should be injected from the parent PathElements for their own name',
      states: STATES,
      async run(router, trace, engine) {
        const context = new engine.classes.ResolveContext(
          await pathTo(router, 'H'),
        );

        trace.log('own', await context.getResolvable('_G').get(context));
        trace.log('value', await invoke(engine, context, '_H'));
      },
      expected: ['own "G_G"', 'value "G_GH"'],
    },
    {
      label:
        'Resolvables should fail to inject same-name deps to self if no parent PathElement contains the name.',
      states: STATES,
      async run(router, trace, engine) {
        const context = new engine.classes.ResolveContext(
          await pathTo(router, 'I'),
        );

        await trace.outcome('invoke', invoke(engine, context, '_I'));
      },
      expected: [
        'invoke rejected Error Could not find Dependency Injection token: "_I"',
      ],
    },
    {
      label:
        'Pre-Resolved Path from previous resolve operation should be re-useable when used in another resolve operation',
      async run(router, trace, { classes: { ResolveContext: Context } }) {
        for (const state of counted(trace))
          router.stateRegistry.register(state);

        const path = await pathTo(router, 'L');
        await new Context(path.slice(0, -1)).resolvePath();
        trace.log('resolved K');
        await new Context(path).resolvePath();
      },
      expected: [
        'ran "J"',
        'ran "JJ2"',
        'ran "JJ2K"',
        'resolved K',
        'ran "JJ2KL"',
      ],
    },
    {
      label:
        'makePath: a ResolveContext over `new PathNode(state)` should find the state resolves',
      states: STATES,
      async run({ stateRegistry }, trace, { classes }) {
        const path = ['A', 'B'].map(
          (name) => new classes.PathNode(stateRegistry.matcher.find(name)),
        );

        const context = new classes.ResolveContext(path);
        await context.resolvePath();
        traceData(context, trace, 'data');
      },
      expected: ['data ["_A2=A2","_A=A","_B2=B2","_B=B"]'],
      diverges: { why: '#2925', trace: ['data []'] },
    },
    {
      label: 'should not re-resolve data, when redirecting to a child',
      async run(router, trace) {
        const { stateRegistry, stateService, transitionService } = router;

        for (const state of counted(trace)) stateRegistry.register(state);

        transitionService.onStart({ to: 'J' }, async (trans) => {
          await trans.injector().getAsync('_J');

          return stateService.target('K');
        });
        await trace.outcome('go', stateService.go('J'));
      },
      expected: ['ran "J"', 'ran "JJ2"', 'ran "JJ2K"', 'go resolved "K"'],
    },
    {
      label:
        'should not re-resolve data, when redirecting to self with dynamic parameter update',
      async run({ stateRegistry, stateService, transitionService }, trace) {
        stateRegistry.register({
          name: 'dynamic',
          url: '/dynamic/{param}',
          params: { param: { dynamic: true } },
          resolvePolicy: { when: 'EAGER' },
          resolve: { data: () => trace.log('expensive') },
        });
        transitionService.onEnter({ entering: 'dynamic' }, (trans) =>
          trans.params().param === 'initial'
            ? stateService.target('dynamic', { param: 'redirected' })
            : undefined,
        );
        await trace.outcome(
          'go',
          stateService.go('dynamic', { param: 'initial' }),
        );
        trace.where();
      },
      expected: [
        'expensive',
        'go resolved "dynamic"',
        'at dynamic {"#":null,"param":"redirected"} /dynamic/redirected',
      ],
    },
    {
      label:
        'NOWAIT Resolve Policy should wait for WAIT resolves and not wait for NOWAIT resolves',
      states: [nowait],
      async run({ stateService, transitionService }, trace) {
        let promise = Promise.resolve('');
        transitionService.onSuccess({}, (trans) => {
          const injector = trans.injector();
          promise = injector.get<Promise<string>>('nowait');

          const resolvable = trans
            .treeChanges('to')
            .at(-1)
            ?.resolvables.find(({ token }) => token === 'nowait');

          trace.log(
            'success',
            promise instanceof Promise,
            injector.getAsync('nowait') === promise,
            injector.get('wait'),
            resolvable?.resolved,
            resolvable?.data,
          );
        });
        await stateService.go('nowait');
        trace.log('later', await promise);
      },
      expected: [
        'success true true "should wait" false undefined',
        'later "foobar"',
      ],
    },
    {
      label:
        'custom Resolve Policy should wait for the promise to resolve before finishing the transition',
      async run({ stateRegistry, stateService }, trace) {
        stateRegistry.register({
          name: 'custom',
          resolve: {
            wait: () => ({ useMe: delay(1).then(() => 'myAwaitedValue') }),
          },
          resolvePolicy: {
            async: ({ useMe }: { useMe: Promise<string> }) => useMe,
          },
        });
        const promise = stateService.go('custom');
        await promise;
        trace.log('value', promise.transition.injector().get('wait'));
      },
      expected: ['value "myAwaitedValue"'],
    },
  ],
};

export const resolveSpecs: readonly CoreSpec[] = [resolves];
