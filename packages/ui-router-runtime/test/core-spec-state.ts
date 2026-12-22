// Ported from @uirouter/core 6.1.2 (MIT, Copyright (c) 2013-2015 The AngularUI Team, Karsten Sperling) — test/stateRegistrySpec.ts, stateBuilderSpec.ts, stateMatcherSpec.ts, stateServiceSpec.ts, targetStateSpec.ts, https://github.com/ui-router/core
import type { StateDeclaration, UIRouter } from '@uirouter/core';

import { delay, names } from './core-spec-engine.ts';
import type {
  CoreSpec,
  CoreSpecCase,
  UnrecordedCase,
} from './core-spec-engine.ts';
import { settle } from './engine-router.ts';
import type { CaseTrace } from './engine-router.ts';

/* oxlint-disable typescript/no-deprecated, typescript/no-unsafe-member-access, typescript/use-unknown-in-catch-callback-variable -- the ported cases cover core's whole surface: its `any` values, `Function` deregisters, rejections and deprecated members */
/* oxlint-disable anti-slop/no-chained-type-assertions -- some cases pass what core accepts but its types leave out */

const TREE: StateDeclaration[] = [
  { name: 'A' },
  { name: 'A.B' },
  { name: 'A.B.C' },
  { name: 'A.B.C.D' },
];

const traceStates = ({ stateRegistry }: UIRouter, trace: CaseTrace) =>
  trace.log('states', names(stateRegistry.get()));

const traceChanges = (
  { stateRegistry }: UIRouter,
  trace: CaseTrace,
  label = '',
) =>
  stateRegistry.onStatesChanged((event, states) =>
    trace.log(`${label}${event}`, names(states)),
  );

const registry: CoreSpec = {
  spec: 'stateRegistrySpec',
  cases: [
    {
      label: 'register should queue children until their parents exist',
      states: TREE,
      run(router, trace) {
        router.stateRegistry.register({ name: 'A.B.C.D.E.F' });
        router.stateRegistry.register({ name: 'A.B.C.D.E.F.G' });
        traceStates(router, trace);
        router.stateRegistry.register({ name: 'A.B.C.D.E' });
        traceStates(router, trace);
      },
      expected: [
        'states "(root) A A.B A.B.C A.B.C.D"',
        'states "(root) A A.B A.B.C A.B.C.D A.B.C.D.E A.B.C.D.E.F A.B.C.D.E.F.G"',
      ],
    },
    {
      label: 'deregister should remove a state by name, then by reference',
      states: TREE,
      run(router, trace) {
        const { stateRegistry } = router;
        trace.log('removed', names(stateRegistry.deregister('A.B.C.D')));
        traceStates(router, trace);
        const state = stateRegistry.get('A.B.C');
        trace.log('removed', names(stateRegistry.deregister(state)));
        traceStates(router, trace);
      },
      expected: [
        'removed "A.B.C.D"',
        'states "(root) A A.B A.B.C"',
        'removed "A.B.C"',
        'states "(root) A A.B"',
      ],
    },
    {
      label: 'deregister should remove a state tree',
      states: [...TREE, { name: 'A.B.X' }],
      run(router, trace) {
        const { stateRegistry } = router;
        trace.log('removed', names(stateRegistry.deregister('A.B')));
        traceStates(router, trace);
      },
      expected: ['removed "A.B.C.D A.B.X A.B.C A.B"', 'states "(root) A"'],
    },
    {
      label: "deregister should also remove the state's url rule",
      states: [...TREE, { name: 'A.B.X', url: '/foo' }],
      async run(router, trace) {
        const { stateRegistry, urlService } = router;
        urlService.url('/foo');
        urlService.sync();
        await settle();
        trace.where();
        trace.log('rules', urlService.rules.rules().length);
        stateRegistry.deregister('A.B.X');
        trace.log('rules', urlService.rules.rules().length);
        trace.log('match', urlService.match({ path: '/foo' }));
      },
      expected: [
        'at A.B.X {"#":null} /foo',
        'rules 1',
        'rules 0',
        'match undefined',
      ],
    },
    {
      label:
        'onStatesChanged callback should be invoked with `registered` when multiple queued states are registered',
      states: TREE,
      run(router, trace) {
        traceChanges(router, trace);
        router.stateRegistry.register({ name: 'A.B.C.D.E.F' });
        trace.log('queued');
        router.stateRegistry.register({ name: 'A.B.C.D.E' });
      },
      expected: ['queued', 'registered "A.B.C.D.E A.B.C.D.E.F"'],
    },
    {
      label:
        'onStatesChanged callback should be invoked with `registered` when there are orphaned states',
      states: TREE,
      run(router, trace) {
        traceChanges(router, trace);
        router.stateRegistry.register({ name: 'A.B.C.D.E.F.G' });
        router.stateRegistry.register({ name: 'A.B.C.D.E' });
        traceStates(router, trace);
      },
      expected: [
        'registered "A.B.C.D.E"',
        'states "(root) A A.B A.B.C A.B.C.D A.B.C.D.E"',
      ],
    },
    {
      label:
        'onStatesChanged callback should be invoked with `deregistered` when a state tree is deregistered',
      states: TREE,
      run(router, trace) {
        traceChanges(router, trace);
        router.stateRegistry.deregister('A.B');
      },
      expected: ['deregistered "A.B.C.D A.B.C A.B"'],
    },
    {
      label:
        'onStatesChanged callback should support multiple callbacks, and remove one when its deregister function is invoked',
      run(router, trace) {
        const off = traceChanges(router, trace, '1 ');
        traceChanges(router, trace, '2 ');
        router.stateRegistry.register({ name: 'A3.B' });
        router.stateRegistry.register({ name: 'A3' });
        off();
        router.stateRegistry.register({ name: 'A4' });
      },
      expected: [
        '1 registered "A3 A3.B"',
        '2 registered "A3 A3.B"',
        '2 registered "A4"',
      ],
    },
  ],
};

const ON_ENTER = () => undefined;

class PrototypeState {
  declare name: string;
}

Object.assign(PrototypeState.prototype, {
  name: 'proto',
  abstract: true,
  url: '/proto',
  params: { foo: 'foo' },
  data: { bar: 'bar' },
  resolve: { baz: () => 'baz' },
  onEnter: ON_ENTER,
});

class NestedPrototypeState {
  declare name: string;
}

Object.assign(NestedPrototypeState.prototype, {
  parent: 'proto',
  name: 'nested',
  url: '/nested',
  data: { own: 1 },
});

const builder: CoreSpec = {
  spec: 'stateBuilderSpec',
  cases: [
    {
      label: 'interface name() should concatenate parent names',
      run({ stateRegistry }, trace) {
        const foo = stateRegistry.register({ name: 'foo' });
        const bar = stateRegistry.register({ name: 'bar', parent: 'foo' });
        const baz = stateRegistry.register({ name: 'baz', parent: bar.self });
        trace.log('names', names([foo, bar, baz]));
        trace.log('strings', bar.toString(), baz.toString());
        trace.log('parents', bar.parent === foo, baz.parent === bar);
        trace.log('includes', baz.includes);
      },
      expected: [
        'names "foo bar baz"',
        'strings "foo.bar" "foo.bar.baz"',
        'parents true true',
        'includes {"":true,"foo":true,"bar":true,"baz":true}',
      ],
    },
    {
      label:
        'interface parentName() should error if parent: is specified *AND* the state name has a dot (.) in it',
      states: [{ name: 'home' }],
      run({ stateRegistry }, trace) {
        trace.attempt('register', () =>
          stateRegistry.register({ name: 'home.error', parent: 'home' }),
        );
      },
      expected: [
        "register threw Error States that specify the 'parent:' property should not have a '.' in their name (home.error)",
      ],
    },
    {
      label: 'state building should inherit parent data',
      states: [
        { name: 'home', data: { val1: 'foo', val2: 'bar' } },
        { name: 'home.child', data: { val2: 'baz' } },
        { name: 'home.child.none' },
      ],
      run({ stateRegistry }, trace) {
        for (const name of ['home', 'home.child', 'home.child.none']) {
          // SAFETY: the data the case declares.
          const data = stateRegistry.get(name).data as Record<string, string>;
          trace.log(name, data.val1, data.val2, Object.keys(data));
        }
      },
      expected: [
        'home "foo" "bar" ["val1","val2"]',
        'home.child "foo" "baz" ["val2"]',
        'home.child.none "foo" "baz" []',
      ],
    },
    {
      label:
        'state building should compile a UrlMatcher for ^ URLs, and concatenate the others from the root',
      run({ stateRegistry }, trace) {
        const register = (state: StateDeclaration) =>
          trace.log(
            `${state.name}`,
            stateRegistry.register(state).url?.toString(),
          );

        register({ name: 'home', url: '/home?q' });
        register({ name: 'home.child', url: '/child/:id' });
        register({ name: 'home.child.abs', url: '^/abs' });
        register({ name: 'home.none' });
        register({ name: 'home.none.leaf', url: '/leaf' });
        register({ name: 'home.empty', url: '' });
      },
      expected: [
        'home "/home?q"',
        'home.child "/child/:id"',
        'home.child.abs "/abs"',
        'home.none undefined',
        'home.none.leaf "/leaf"',
        'home.empty ""',
      ],
    },
    {
      label: 'state building should pass through empty URLs',
      run({ stateRegistry }, trace) {
        const state = stateRegistry.register({ name: 'foo' });
        trace.log('url', state.url ?? null, state.navigable ?? null);
      },
      expected: ['url null null'],
    },
    {
      label: 'state building should throw on invalid UrlMatchers',
      run({ stateRegistry }, trace) {
        trace.attempt('register', () =>
          stateRegistry.register({
            name: 'foo',
            // SAFETY: an invalid url, as an untyped caller can declare.
            url: { foo: 'bar' } as unknown as string,
          }),
        );
      },
      expected: [
        "register threw Error Invalid url '[object Object]' in state 'foo'",
      ],
      diverges: {
        why: '#2926',
        trace: ["register threw Error Invalid url in state 'foo'"],
      },
    },
    {
      label:
        'state building should pass through custom UrlMatchers (declared as the state url)',
      run({ stateRegistry, urlMatcherFactory }, trace) {
        trace.attempt('register', () =>
          stateRegistry
            .register({
              name: 'foo',
              // SAFETY: core's builder takes a compiled matcher where its types name a string.
              url: urlMatcherFactory.compile('/foo/:id') as unknown as string,
            })
            .url.format({ id: 'x' }),
        );
      },
      expected: ['register "/foo/x"'],
      diverges: {
        why: '#2844',
        trace: ["register threw Error Invalid url in state 'foo'"],
      },
    },
    {
      label:
        'state definitions with prototypes should use `parent`, `name`, `abstract`, `url`, `params` and `data` from the prototype',
      run({ stateRegistry }, trace) {
        const nested = stateRegistry.register(new NestedPrototypeState());
        const state = stateRegistry.register(new PrototypeState());
        trace.log('parent', nested.parent === state);
        trace.log('name', state.name, nested.name);
        trace.log(
          'abstract',
          state.abstract ? 'yes' : 'no',
          nested.abstract ? 'yes' : 'no',
        );
        trace.log('url', state.url.toString(), nested.url.toString());
        trace.log('param', state.parameter('foo')?.value());
        // SAFETY: the data the prototypes declare.
        const data = nested.data as { own: number; bar: string };
        trace.log('data', data.own, data.bar);
      },
      expected: [
        'parent true',
        'name "proto" "nested"',
        'abstract "yes" "no"',
        'url "/proto" "/nested"',
        'param "foo"',
        'data 1 "bar"',
      ],
    },
    {
      label:
        'state definitions with prototypes should use `resolve` and `onEnter` from the prototype',
      run({ stateRegistry }, trace) {
        const state = stateRegistry.register(new PrototypeState());
        trace.log(
          'resolvables',
          state.resolvables.map(({ token }) => String(token)),
        );
        trace.log('onEnter', state.self.onEnter === ON_ENTER);
      },
      expected: ['resolvables ["baz"]', 'onEnter true'],
    },
    {
      label:
        'stateBuilder.ts: decorator() wraps the builder of each StateObject property',
      run({ stateRegistry }, trace) {
        for (const property of [
          'parent',
          'data',
          'url',
          'navigable',
          'params',
          'path',
          'includes',
          'resolvables',
        ])
          stateRegistry.decorator(property, (state, parent) => {
            if (state.name) trace.log('build', property, state.name);

            // SAFETY: the builder core passes for the property.
            return parent?.(state) as object;
          });

        stateRegistry.register({ name: 'foo', url: '/foo' });
      },
      expected: [
        'build "parent" "foo"',
        'build "data" "foo"',
        'build "url" "foo"',
        'build "navigable" "foo"',
        'build "params" "foo"',
        'build "path" "foo"',
        'build "includes" "foo"',
        'build "resolvables" "foo"',
      ],
    },
    {
      label:
        'state definitions with prototypes should copy `onEnter` and `redirectTo` to the built state',
      run({ stateRegistry }, trace) {
        const state = stateRegistry.register({
          name: 'foo',
          onEnter: ON_ENTER,
          redirectTo: 'bar',
        });

        trace.log('onEnter', state.onEnter === ON_ENTER);
        trace.log('redirectTo', state.redirectTo);
      },
      expected: ['onEnter true', 'redirectTo "bar"'],
      diverges: {
        why: '#2921',
        trace: ['onEnter false', 'redirectTo undefined'],
      },
    },
    {
      label:
        'stateObject.ts: StateObject members abstract, $$state(), is(), fqn() and root()',
      states: [{ name: 'foo' }],
      run({ stateRegistry }, trace) {
        const bar = stateRegistry.register({ name: 'bar', parent: 'foo' });
        trace.log('abstract', bar.abstract);
        // SAFETY: core sets the member its type leaves out.
        const self = bar as typeof bar & { $$state(): typeof bar };
        trace.attempt('$$state', () => self.$$state() === bar);
        trace.attempt('fqn', () => bar.fqn());
        trace.attempt('root', () => bar.root() === stateRegistry.root());
        trace.attempt('is name', () => bar.is('bar'));
        trace.attempt('is declaration', () => bar.is(bar.self));
      },
      expected: [
        'abstract undefined',
        '$$state true',
        'fqn "foo.bar"',
        'root true',
        'is name false',
        'is declaration true',
      ],
      diverges: {
        why: '#2921',
        trace: [
          'abstract false',
          '$$state threw Error self.$$state is not a function',
          'fqn threw Error bar.fqn is not a function',
          'root threw Error bar.root is not a function',
          'is name threw Error bar.is is not a function',
          'is declaration threw Error bar.is is not a function',
        ],
      },
    },
    {
      label: 'stateObject.ts: register() takes a class marked __uiRouterState',
      run({ stateRegistry }, trace) {
        class Marked {
          static readonly __uiRouterState = true;
          name = 'marked';
          url = '/marked';
        }

        trace.attempt('name', () => stateRegistry.register(Marked).name);
        trace.log('registered', stateRegistry.get('marked')?.url);
      },
      expected: ['name "marked"', 'registered "/marked"'],
      diverges: {
        why: '#2922',
        trace: ['name "Marked"', 'registered undefined'],
      },
    },
  ],
};

const matcher: CoreSpec = {
  spec: 'stateMatcherSpec',
  cases: [
    {
      label: 'should find states by name, declaration and state object',
      run({ stateRegistry }, trace) {
        const home = { name: 'home' };
        const state = stateRegistry.register(home);
        const { matcher: find } = stateRegistry;
        trace.log('name', find.find('home') === state);
        trace.log('declaration', find.find(home) === state);
        trace.log('object', find.find(state) === state);
        trace.log('other declaration', find.find({ name: 'home' }));
        trace.log('missing', find.find('home.about'));
        trace.log('root', find.find('') === stateRegistry.root());
        // SAFETY: core accepts and rejects a nullish name.
        const missing = undefined as unknown as string;
        trace.log('undefined', find.find(missing));
      },
      expected: [
        'name true',
        'declaration true',
        'object true',
        'other declaration undefined',
        'missing undefined',
        'root true',
        'undefined undefined',
      ],
    },
    {
      label: 'should resolve relative paths',
      states: [
        'other',
        'other.foo',
        'home',
        'home.about',
        'home.about.company',
        'home.about.people',
        'home.about.people.person',
      ].map((name) => ({ name })),
      run({ stateRegistry }, trace) {
        for (const [name, base] of [
          ['.', 'home.about'],
          ['^', 'home.about'],
          ['^.company', 'home.about.people'],
          ['^.^.company', 'home.about.people.person'],
          ['^.foo', 'home'],
          ['^.other.foo', 'home'],
          ['^.^', 'home'],
        ] as const)
          trace.attempt(
            `${name} from ${base}`,
            () => stateRegistry.matcher.find(name, base)?.name,
          );

        trace.attempt('no base', () => stateRegistry.matcher.find('^'));
      },
      expected: [
        '. from home.about "home.about"',
        '^ from home.about "home"',
        '^.company from home.about.people "home.about.company"',
        '^.^.company from home.about.people.person "home.about.company"',
        '^.foo from home undefined',
        '^.other.foo from home "other.foo"',
        "^.^ from home threw Error Path '^.^' not valid for state 'home'",
        "no base threw Error No reference point given for path '^'",
      ],
    },
    {
      label: 'should determine whether a path is relative',
      states: [{ name: 'home' }],
      run({ stateRegistry }, trace) {
        for (const name of ['.', '.foo', '^', '^.foo', 'foo'])
          trace.attempt(name, () => stateRegistry.matcher.isRelative(name));

        trace.attempt('resolvePath', () =>
          stateRegistry.matcher.resolvePath('.child', 'home'),
        );
      },
      expected: [
        '. true',
        '.foo true',
        '^ true',
        '^.foo true',
        'foo false',
        'resolvePath "home.child"',
      ],
      diverges: {
        why: '#2921',
        trace: [
          '. threw Error stateRegistry.matcher.isRelative is not a function',
          '.foo threw Error stateRegistry.matcher.isRelative is not a function',
          '^ threw Error stateRegistry.matcher.isRelative is not a function',
          '^.foo threw Error stateRegistry.matcher.isRelative is not a function',
          'foo threw Error stateRegistry.matcher.isRelative is not a function',
          'resolvePath threw Error stateRegistry.matcher.resolvePath is not a function',
        ],
      },
    },
  ],
};

const FOO_BAR_BAZ: StateDeclaration[] = [
  { name: 'foo' },
  { name: 'foo.bar' },
  { name: 'baz' },
];

const targetState: CoreSpec = {
  spec: 'targetStateSpec',
  cases: [
    {
      label:
        'constructor should accept a state name, a StateObject and a StateDeclaration',
      states: FOO_BAR_BAZ,
      run({ stateRegistry }, trace, { classes }) {
        const state = stateRegistry.matcher.find('foo.bar');

        for (const [label, target] of [
          ['name', 'foo.bar'],
          ['object', state],
          ['declaration', state.self],
        ] as const) {
          const ref = new classes.TargetState(stateRegistry, target);
          trace.log(
            label,
            ref.identifier() === target,
            ref.name(),
            ref.$state() === state,
            ref.state() === state.self,
            ref.params(),
          );
        }
      },
      expected: [
        'name true "foo.bar" true true {}',
        'object true "foo.bar" true true {}',
        'declaration true "foo.bar" true true {}',
      ],
    },
    {
      label: 'should validate state definition',
      states: FOO_BAR_BAZ,
      run({ stateRegistry }, trace, { classes: { TargetState } }) {
        for (const ref of [
          new TargetState(stateRegistry, 'notfound', {}, { relative: 'foo' }),
          new TargetState(stateRegistry, 'notfound'),
          new TargetState(stateRegistry, 'foo'),
        ])
          trace.log('valid', ref.valid(), ref.exists(), ref.error());
      },
      expected: [
        `valid false false "Could not resolve 'notfound' from state 'foo'"`,
        `valid false false "No such state 'notfound'"`,
        'valid true true undefined',
      ],
    },
    {
      label: '.isDef should return true for TargetStateDef objects only',
      states: FOO_BAR_BAZ,
      run({ stateRegistry }, trace, { classes: { TargetState } }) {
        trace.log(
          'isDef',
          TargetState.isDef({ state: 'foo' }),
          TargetState.isDef({ state: { name: 'foo' } }),
          TargetState.isDef(new TargetState(stateRegistry, 'foo')),
        );
      },
      expected: ['isDef true true false'],
    },
    {
      label:
        '.withState, .withOptions and .withParams should replace or merge into a new TargetState',
      states: FOO_BAR_BAZ,
      run({ stateRegistry }, trace, { classes: { TargetState } }) {
        const ref = new TargetState(
          stateRegistry,
          'baz',
          { a: 1 },
          { relative: 'foo' },
        );

        trace.log('relative', ref.withState('.bar').state().name);
        trace.log('options', ref.withOptions({ inherit: false }).options());
        trace.log(
          'replaced options',
          ref.withOptions({ inherit: false }, true).options(),
        );
        trace.log('params', ref.withParams({ b: 2 }).params());
        trace.log('replaced params', ref.withParams({ b: 2 }, true).params());
        trace.log('original', ref.name(), ref.params(), ref.options());
      },
      expected: [
        'relative "foo.bar"',
        'options {"relative":"foo","inherit":false}',
        'replaced options {"inherit":false}',
        'params {"a":1,"b":2}',
        'replaced params {"b":2}',
        'original "baz" {"a":1} {"relative":"foo"}',
      ],
    },
  ],
};

const FLAT: StateDeclaration[] = [
  { name: 'A', url: '/a' },
  { name: 'B', url: '/b' },
  { name: 'C', url: '/c' },
  { name: 'D', url: '/d', params: { x: null, y: null } },
  { name: 'DD', url: '/dd', parent: 'D', params: { z: null } },
];

const DYNAMIC: StateDeclaration[] = [
  {
    name: 'dyn',
    url: '^/dynstate/:path/:pathDyn?search&searchDyn',
    params: { pathDyn: { dynamic: true }, searchDyn: { dynamic: true } },
  },
  {
    name: 'dyn.child',
    url: '/child',
    params: { config: 'c1', configDyn: { value: null, dynamic: true } },
  },
];

const DYN_PARAMS = {
  path: 'p1',
  pathDyn: 'pd1',
  search: 's1',
  searchDyn: 'd1',
};

const traceHooks = ({ transitionService }: UIRouter, trace: CaseTrace) => {
  transitionService.onEnter({}, (_trans, state) =>
    trace.log('enter', state.name),
  );
  transitionService.onRetain({}, (_trans, state) =>
    trace.log('retain', state.name),
  );
  transitionService.onExit({}, (_trans, state) =>
    trace.log('exit', state.name),
  );
  transitionService.onSuccess({}, (trans) =>
    trace.log('success', trans.to().name),
  );
};

const dynamicCase = (
  label: string,
  act: (router: UIRouter) => { transition: { dynamic(): boolean } } | void,
  from = 'dyn',
): UnrecordedCase => ({
  label: `.transitionTo() dynamic transitions ${label}`,
  states: DYNAMIC,
  async run(router, trace) {
    await router.stateService.go(from, DYN_PARAMS);
    traceHooks(router, trace);
    const result = act(router);

    if (result) trace.log('dynamic', result.transition.dynamic());

    await settle();
    trace.where();
  },
});

const slow = ({ transitionService }: UIRouter) =>
  transitionService.onStart({}, () => delay(20));

const DOH = new Error('doh');

type Hook =
  | 'onBefore'
  | 'onStart'
  | 'onEnter'
  | 'onRetain'
  | 'onExit'
  | 'onFinish'
  | 'onSuccess'
  | 'onError';

const failingHook = (
  hook: Hook,
  rejects: boolean,
  expected: string[],
): CoreSpecCase => ({
  label: `defaultErrorHandler should be called when ${
    rejects
      ? `a rejected promise is returned from an ${hook} hook`
      : `an ${hook} hook throws`
  }`,
  states: [{ name: 'a' }, { name: 'a.b' }],
  async run({ stateService, transitionService }, trace) {
    await stateService.go('a');

    stateService.defaultErrorHandler((failure) =>
      trace.log('handled', String(failure.detail), failure.type),
    );

    if (hook === 'onExit') await stateService.go('a.b');

    if (hook === 'onError')
      transitionService.onStart({}, () => {
        throw new Error('start');
      });

    transitionService[hook]({}, () => {
      if (rejects) return Promise.reject(DOH);

      throw DOH;
    });

    await stateService.go(hook === 'onExit' ? 'a' : 'a.b').then(
      () => trace.log('resolved'),
      (failure: { detail: Error }) =>
        trace.log('rejected', failure.detail.message),
    );
    await settle();
    trace.log('at', stateService.current.name);
  },
  expected,
});

const failsAt = (at: string) => [
  'handled "Error: doh" 6',
  'rejected "doh"',
  `at "${at}"`,
];

const SUCCEEDS = ['handled "Error: doh" 6', 'resolved', 'at "a.b"'];

const HOOK_FAILURES: CoreSpecCase[] = [
  ...(
    ['onBefore', 'onStart', 'onEnter', 'onRetain', 'onFinish'] as const
  ).flatMap((hook) => [
    failingHook(hook, false, failsAt('a')),
    failingHook(hook, true, failsAt('a')),
  ]),
  failingHook('onExit', false, failsAt('a.b')),
  failingHook('onExit', true, failsAt('a.b')),
  failingHook('onSuccess', false, SUCCEEDS),
  failingHook('onSuccess', true, SUCCEEDS),
  // A throw is handled as the hook runs, ahead of the transition's own error; a rejection after it.
  failingHook('onError', false, [
    'handled "Error: doh" 6',
    'handled "Error: start" 6',
    'rejected "start"',
    'at "a"',
  ]),
  failingHook('onError', true, [
    'handled "Error: start" 6',
    'handled "Error: doh" 6',
    'rejected "start"',
    'at "a"',
  ]),
];

const HREF_PARAMS = { path: 'example', query1: 'aa', query2: 'bb' };

const service: CoreSpec = {
  spec: 'stateServiceSpec',
  cases: [
    {
      label: 'transitionTo should handle redirects',
      states: FLAT,
      async run({ stateService, transitionService }, trace) {
        transitionService.onStart({ to: 'D' }, () => stateService.target('C'));
        transitionService.onStart({ to: 'C' }, (trans) => {
          const { redirectedFrom, source } = trans.options();
          trace.log('redirect', redirectedFrom?.to().name, source);
        });
        const promise = stateService.go('D');
        await trace.outcome('go', promise);
        trace.log('original', promise.transition.to().name);
      },
      expected: ['redirect "D" "redirect"', 'go resolved "C"', 'original "D"'],
    },
    {
      label: 'transitionTo should error after 20+ async redirects',
      states: FLAT,
      async run({ stateService, transitionService }, trace) {
        let errors = 0;
        transitionService.onEnter({ entering: 'D' }, () =>
          stateService.target('D'),
        );
        transitionService.onError({}, () => {
          errors++;
        });
        await stateService
          .go('D')
          .catch((error: Error) => trace.log('rejected', error.message));
        trace.log('errors', errors);
      },
      expected: [
        'rejected "Too many consecutive Transition redirects (20+)"',
        'errors 21',
      ],
    },
    {
      label:
        'transitionTo synchronous redirects should not be allowed to cause an infinite redirect loop',
      states: FLAT,
      async run({ stateService, transitionService }, trace) {
        let count = 0;
        transitionService.onBefore({ entering: 'D' }, () => {
          count++;

          return stateService.target('D');
        });
        await stateService
          .go('D')
          .catch((error: Error) => trace.log('rejected', error.message));
        trace.log('count', count);
      },
      expected: [
        'rejected "Too many consecutive Transition redirects (20+)"',
        'count 21',
      ],
    },
    {
      label:
        'transitionTo should update the URL in response to synchronizing URL then redirecting, and not otherwise',
      states: FLAT,
      async run({ stateService, transitionService, urlService }, trace) {
        transitionService.onStart({ to: 'C' }, () => stateService.target('D'));
        urlService.listen();

        for (const url of ['/b?extra=1', '/c']) {
          urlService.url(url);
          await settle();
          trace.where();
        }
      },
      expected: [
        'at B {"#":null} /b?extra=1',
        'at D {"#":null,"x":null,"y":null} /d',
      ],
    },
    {
      label: '.transitionTo() returns a promise for the target state',
      states: FLAT,
      async run({ stateService }, trace) {
        const promise = stateService.transitionTo('A', {});
        trace.log('to', promise.transition.to().name);
        trace.log('same', Object.is(await promise, stateService.get('A')));
      },
      expected: ['to "A"', 'same true'],
    },
    {
      ...dynamicCase(
        'is considered fully dynamic when only dynamic params have changed',
        ({ stateService }) =>
          stateService.go('.', { pathDyn: 'pd2', searchDyn: 'd2' }),
      ),
      expected: [
        'dynamic true',
        'retain ""',
        'retain "dyn"',
        'success "dyn"',
        'at dyn {"#":null,"path":"p1","pathDyn":"pd2","search":"s1","searchDyn":"d2"} /dynstate/p1/pd2?search=s1&searchDyn=d2',
      ],
    },
    {
      ...dynamicCase(
        'is not considered fully dynamic if any state is entered',
        ({ stateService }) => stateService.go('dyn.child'),
      ),
      expected: [
        'dynamic false',
        'retain ""',
        'retain "dyn"',
        'enter "dyn.child"',
        'success "dyn.child"',
        'at dyn.child {"#":null,"path":"p1","pathDyn":"pd1","search":"s1","searchDyn":"d1","config":"c1","configDyn":null} /dynstate/p1/pd1/child?search=s1&searchDyn=d1',
      ],
    },
    {
      ...dynamicCase(
        'is not considered fully dynamic if any state is exited',
        ({ stateService }) => stateService.go('dyn'),
        'dyn.child',
      ),
      expected: [
        'dynamic false',
        'exit "dyn.child"',
        'retain ""',
        'retain "dyn"',
        'success "dyn"',
        'at dyn {"#":null,"path":"p1","pathDyn":"pd1","search":"s1","searchDyn":"d1"} /dynstate/p1/pd1?search=s1&searchDyn=d1',
      ],
    },
    {
      ...dynamicCase(
        'is not considered fully dynamic if any state is reloaded',
        ({ stateService }) =>
          stateService.go('dyn', undefined, { reload: true }),
      ),
      expected: [
        'dynamic false',
        'exit "dyn"',
        'exit ""',
        'enter ""',
        'enter "dyn"',
        'success "dyn"',
        'at dyn {"#":null,"path":"p1","pathDyn":"pd1","search":"s1","searchDyn":"d1"} /dynstate/p1/pd1?search=s1&searchDyn=d1',
      ],
    },
    {
      ...dynamicCase(
        'exits and enters a state when a non-dynamic search param changes',
        ({ stateService }) => stateService.go('dyn', { search: 's2' }),
      ),
      expected: [
        'dynamic false',
        'exit "dyn"',
        'retain ""',
        'enter "dyn"',
        'success "dyn"',
        'at dyn {"#":null,"path":"p1","pathDyn":"pd1","search":"s2","searchDyn":"d1"} /dynstate/p1/pd1?search=s2&searchDyn=d1',
      ],
    },
    {
      ...dynamicCase(
        'exits and enters a state when a non-dynamic path param changes',
        ({ stateService }) => stateService.go('dyn', { path: 'p2' }),
      ),
      expected: [
        'dynamic false',
        'exit "dyn"',
        'retain ""',
        'enter "dyn"',
        'success "dyn"',
        'at dyn {"#":null,"path":"p2","pathDyn":"pd1","search":"s1","searchDyn":"d1"} /dynstate/p2/pd1?search=s1&searchDyn=d1',
      ],
    },
    {
      ...dynamicCase(
        'does not exit nor enter a state when only dynamic params change (triggered via url)',
        ({ urlService }) => {
          urlService.url('/dynstate/p1/pd1?search=s1&searchDyn=d2');
          urlService.sync();
        },
      ),
      expected: [
        'retain ""',
        'retain "dyn"',
        'success "dyn"',
        'at dyn {"#":null,"path":"p1","pathDyn":"pd1","search":"s1","searchDyn":"d2"} /dynstate/p1/pd1?search=s1&searchDyn=d2',
      ],
    },
    {
      ...dynamicCase(
        'exits and enters a state when any non-dynamic params change (triggered via url)',
        ({ urlService }) => {
          urlService.url('/dynstate/p1/pd1?search=s2&searchDyn=d2');
          urlService.sync();
        },
      ),
      expected: [
        'exit "dyn"',
        'retain ""',
        'enter "dyn"',
        'success "dyn"',
        'at dyn {"#":null,"path":"p1","pathDyn":"pd1","search":"s2","searchDyn":"d2"} /dynstate/p1/pd1?search=s2&searchDyn=d2',
      ],
    },
    {
      label:
        '.transitionTo() performs a shallow copy to $stateParams (for object parameters), and updates the object reference in-place',
      states: FLAT,
      async run({ stateService }, trace) {
        const { params } = stateService;
        const x = { foo: '123' };
        await stateService.go('D', { x });
        trace.log('param', stateService.params.x === x);
        trace.log('params', stateService.params === params);
      },
      expected: ['param true', 'params true'],
    },
    {
      label:
        ".transitionTo() (with dynamic params because reloadOnSearch=false) doesn't re-enter state",
      states: [{ name: 'RS', url: '^/search?term', reloadOnSearch: false }],
      async run(router, trace) {
        const { stateService, urlService } = router;
        await stateService.go('RS');
        traceHooks(router, trace);
        await stateService.go('.', { term: 'hello' });
        trace.where('go');
        urlService.url('/search?term=bye');
        urlService.sync();
        await settle();
        trace.where('url');
      },
      expected: [
        'retain ""',
        'retain "RS"',
        'success "RS"',
        'go RS {"#":null,"term":"hello"} /search?term=hello',
        'retain ""',
        'retain "RS"',
        'success "RS"',
        'url RS {"#":null,"term":"bye"} /search?term=bye',
      ],
    },
    {
      label: '.transitionTo() ignores non-applicable state parameters',
      states: FLAT,
      async run({ stateService }, trace) {
        await trace.outcome('go', stateService.go('A', { w00t: 'hi mom!' }));
        trace.where();
      },
      expected: ['go resolved "A"', 'at A {"#":null} /a'],
    },
    {
      label:
        '.transitionTo() is ignored when passing the current state and identical parameters, unless reload: true is set',
      states: FLAT,
      async run(router, trace) {
        const { stateService } = router;
        await stateService.go('A');
        traceHooks(router, trace);
        const promise = stateService.transitionTo('A', {});
        await trace.outcome('transition', promise.transition.promise);
        await trace.outcome('go', promise);
        const reload = stateService.transitionTo('A', {}, { reload: true });
        await trace.outcome('reload', reload);
      },
      expected: [
        'transition rejected IGNORED',
        'go resolved "A"',
        'exit "A"',
        'exit ""',
        'enter ""',
        'enter "A"',
        'success "A"',
        'reload resolved "A"',
      ],
    },
    {
      label:
        '.transitionTo() is not ignored if any nodes are found in treechanges.entering or treechanges.exiting',
      states: FLAT,
      async run(router, trace, { classes }) {
        const { stateService, transitionService } = router;
        await stateService.go('A');
        traceHooks(router, trace);
        const node = new classes.PathNode(stateService.$current);
        let list: 'entering' | 'exiting' = 'entering';
        transitionService.onCreate({}, (trans) => {
          trans.treeChanges()[list].push(node);
        });
        await trace.outcome('entering', stateService.transitionTo('A'));
        list = 'exiting';
        await trace.outcome('exiting', stateService.transitionTo('A'));
      },
      expected: [
        'retain ""',
        'retain "A"',
        'enter "A"',
        'success "A"',
        'entering resolved "A"',
        'exit "A"',
        'retain ""',
        'retain "A"',
        'success "A"',
        'exiting resolved "A"',
      ],
    },
    {
      label:
        '.transitionTo() when supercede TransitionOption is false ignores transition if another transition is running',
      states: FLAT,
      async run({ stateService }, trace) {
        await stateService.go('A');
        const active = stateService.transitionTo('B', {});
        await trace.outcome(
          'C',
          stateService.transitionTo('C', {}, { supercede: false }),
        );
        await trace.outcome('B', active);
      },
      expected: [
        'C rejected IGNORED Another transition is in progress and supercede has been set to false in TransitionOptions for the transition. So the transition was ignored in favour of the existing one in progress.',
        'B resolved "B"',
      ],
    },
    {
      label: '.transitionTo() aborts pending transitions (last call wins)',
      states: FLAT,
      async run({ stateService }, trace) {
        await stateService.go('A');
        const superseded = trace.outcome('B', stateService.go('B'));
        await trace.outcome('C', stateService.go('C'));
        await superseded;
      },
      expected: [
        'defaultErrorHandler SUPERSEDED',
        'B rejected SUPERSEDED',
        'C resolved "C"',
      ],
    },
    {
      label:
        '.transitionTo() ignores transitions that are equivalent to the pending transition',
      states: FLAT,
      async run(router, trace) {
        const { stateService } = router;
        await stateService.go('A');
        slow(router);
        await Promise.all(
          ['first', 'second'].map((label) =>
            trace.outcome(label, stateService.go('B').transition.promise),
          ),
        );
        trace.where();
      },
      expected: [
        'second rejected IGNORED',
        'first resolved "B"',
        'at B {"#":null} /b',
      ],
    },
    {
      label:
        '.transitionTo() cancels pending transitions that are superseded by an ignored transition',
      states: FLAT,
      async run(router, trace) {
        const { stateService } = router;
        await stateService.go('A');
        slow(router);
        await Promise.all(
          ['B', 'A'].map((name) =>
            trace.outcome(name, stateService.go(name).transition.promise),
          ),
        );
        trace.where();
      },
      expected: [
        'B rejected ABORTED',
        'A rejected IGNORED',
        'at A {"#":null} /a',
      ],
    },
    {
      label: '.transitionTo() can be manually aborted',
      states: FLAT,
      async run(router, trace) {
        const { stateService } = router;
        await stateService.go('A');
        slow(router);
        const promise = stateService.go('B');
        setTimeout(() => promise.transition.abort());
        await trace.outcome('B', promise);
        trace.where();
      },
      expected: ['B rejected ABORTED', 'at A {"#":null} /a'],
    },
    {
      label:
        '.transitionTo() aborts pending transitions when superseded from callbacks',
      states: [
        ...FLAT,
        {
          name: 'redir',
          url: '/redir',
          onEnter: (trans) => {
            void trans.router.stateService.go('A');
          },
        },
      ],
      async run({ globals, stateService }, trace) {
        await trace.outcome('redir', stateService.go('redir'));
        await globals.transition?.promise;
        trace.where();
      },
      expected: [
        'defaultErrorHandler SUPERSEDED',
        'redir rejected SUPERSEDED',
        'at A {"#":null} /a',
      ],
    },
    {
      label:
        '.transitionTo() does not abort pending transition when a new transition is cancelled by onBefore hook',
      states: FLAT,
      async run({ stateService, transitionService }, trace) {
        let count = 0;
        transitionService.onBefore({}, () => (count++ ? false : delay(20)));
        await Promise.all([
          trace.outcome('first', stateService.go('A')),
          trace.outcome('second', stateService.go('A')),
        ]);
        trace.where();
      },
      expected: [
        'second rejected ABORTED Hook aborted transition',
        'first resolved "A"',
        'at A {"#":null} /a',
      ],
    },
    {
      label: '.transitionTo() triggers onEnter and onExit callbacks',
      states: FLAT,
      async run(router, trace) {
        await router.stateService.go('A');
        traceHooks(router, trace);

        for (const name of ['D', 'DD', 'A']) await router.stateService.go(name);
      },
      expected: [
        'exit "A"',
        'retain ""',
        'enter "D"',
        'success "D"',
        'retain ""',
        'retain "D"',
        'enter "DD"',
        'success "DD"',
        'exit "DD"',
        'exit "D"',
        'retain ""',
        'enter "A"',
        'success "A"',
      ],
    },
    {
      label:
        ".transitionTo() doesn't transition to parent state when child has no URL",
      states: [{ name: 'about', url: '/about' }, { name: 'about.sidebar' }],
      async run({ stateService }, trace) {
        await stateService.go('about.sidebar');
        trace.where();
      },
      expected: ['at about.sidebar {"#":null} /about'],
    },
    {
      label: '.transitionTo() notifies on failed relative state resolution',
      states: FLAT,
      async run({ stateService }, trace) {
        await stateService.go('DD');
        await trace.outcome(
          'go',
          stateService.transitionTo('^.Z', undefined, {
            relative: stateService.$current,
          }),
        );
      },
      expected: ["go rejected INVALID Could not resolve '^.Z' from state 'DD'"],
    },
    {
      label:
        '.transitionTo() runs a transition when the location #fragment is updated',
      states: FLAT,
      async run(router, trace) {
        traceHooks(router, trace);

        for (const hash of ['frag', 'blarg']) {
          await router.stateService.go('A', { '#': hash });
          trace.where();
        }
      },
      expected: [
        'retain ""',
        'enter "A"',
        'success "A"',
        'at A {"#":"frag"} /a#frag',
        'retain ""',
        'retain "A"',
        'success "A"',
        'at A {"#":"blarg"} /a#blarg',
      ],
    },
    {
      label:
        'defaultErrorHandler should not be called when an onCreate hook throws',
      states: FLAT,
      run({ stateService, transitionService }, trace) {
        transitionService.onCreate({}, () => {
          throw DOH;
        });
        trace.attempt('go', () => stateService.go('A'));
      },
      expected: ['go threw ERROR'],
    },
    ...HOOK_FAILURES,
    {
      label:
        'defaultErrorHandler should be not called when a hook aborts or redirects the transition',
      states: FLAT,
      async run({ stateService, transitionService }, trace) {
        transitionService.onFinish({ to: 'A' }, () => false);
        transitionService.onStart({ to: 'B' }, () => stateService.target('C'));
        await trace.outcome('A', stateService.go('A'));
        await trace.outcome('B', stateService.go('B'));
      },
      expected: [
        'A rejected ABORTED Hook aborted transition',
        'B resolved "C"',
      ],
    },
    {
      label:
        '.href() should create a href, a relative one and an absolute one, and handle inherit: false params',
      states: [
        { name: 'foo', url: '/foo' },
        {
          parent: 'foo',
          name: 'bar',
          url: '/bar/:path?query1&query2',
          params: { query1: { inherit: false, value: null } },
        },
      ],
      async run({ stateService }, trace) {
        await stateService.go('bar', {
          path: 'path',
          query1: 'original1',
          query2: 'original2',
        });
        trace.log('href', stateService.href('bar', HREF_PARAMS));
        trace.log(
          'relative',
          stateService.href('^', undefined, { relative: 'bar' }),
        );
        trace.log(
          'absolute',
          stateService.href('bar', HREF_PARAMS, { absolute: true }),
        );
        trace.log('inherited', stateService.href('bar', { path: 'new' }));
      },
      expected: [
        'href "/foo/bar/example?query1=aa&query2=bb"',
        'relative "/foo"',
        'absolute "http://localhost/foo/bar/example?query1=aa&query2=bb"',
        'inherited "/foo/bar/new?query2=original2"',
      ],
    },
  ],
};

export const stateSpecs: readonly CoreSpec[] = [
  registry,
  builder,
  matcher,
  targetState,
  service,
];
