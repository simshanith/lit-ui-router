import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { PathNode, StateDeclaration } from '@uirouter/core';

import { compatRuntime, coreOracle, runCoreSpec } from './core-spec-engine.ts';
import type { CoreSpecCase, CoreSpecEngine } from './core-spec-engine.ts';
import type { CaseTrace } from './engine-router.ts';

// Core's PathNode holds its state's resolvables however it was built, so a
// ResolveContext reads a hand-made path as it reads a transition's.

type Registry = Parameters<CoreSpecCase['run']>[0]['stateRegistry'];

/** A parent and a child, whose resolves log each run. */
const register = (registry: Registry, trace: CaseTrace): void => {
  const ran = (value: string) => {
    trace.log('ran', value);

    return value;
  };

  const states: StateDeclaration[] = [
    {
      name: 'parent',
      resolve: [
        { token: 'user', deps: [], resolveFn: () => ran('user') },
        {
          token: 'eager',
          deps: [],
          policy: { when: 'EAGER' },
          resolveFn: () => ran('eager'),
        },
      ],
    },
    {
      name: 'parent.child',
      resolve: [
        {
          token: 'posts',
          deps: ['user'],
          resolveFn: (user: string) => ran(`${user} posts`),
        },
      ],
    },
  ];

  for (const state of states) registry.register(state);
};

const handMade = (registry: Registry, { classes }: CoreSpecEngine) =>
  ['parent', 'parent.child'].map(
    (name) => new classes.PathNode(registry.matcher.find(name)),
  );

const tokensOf = (path: readonly PathNode[]) =>
  path.map(({ resolvables }) => resolvables.map(({ token }) => String(token)));

const CASES: readonly CoreSpecCase[] = [
  {
    label: 'fetches by policy, a dependency from the parent node',
    async run({ stateRegistry }, trace, engine) {
      register(stateRegistry, trace);
      const path = handMade(stateRegistry, engine);
      const context = new engine.classes.ResolveContext(path);
      trace.log('tokens', context.getTokens());
      await context.resolvePath('EAGER');
      trace.log('fetched eager');
      trace.log('async', await context.injector().getAsync('posts'));
      trace.log('sync', context.injector().get('user'));
    },
    expected: [
      'tokens ["user","eager","posts"]',
      'ran "eager"',
      'fetched eager',
      'ran "user"',
      'ran "user posts"',
      'async "user posts"',
      'sync "user"',
    ],
  },
  {
    label: 'fetches once per node, whichever context reads it',
    async run({ stateRegistry }, trace, engine) {
      register(stateRegistry, trace);
      const { ResolveContext } = engine.classes;
      const path = handMade(stateRegistry, engine);
      await new ResolveContext(path).resolvePath();
      await new ResolveContext(path).resolvePath();
      trace.log('another path');
      await new ResolveContext(handMade(stateRegistry, engine)).resolvePath();
    },
    expected: [
      'ran "user"',
      'ran "eager"',
      'ran "user posts"',
      'another path',
      'ran "user"',
      'ran "eager"',
      'ran "user posts"',
    ],
  },
  {
    label: 'shares resolvables with a copy made before the fetch',
    async run({ stateRegistry }, trace, engine) {
      register(stateRegistry, trace);
      const { PathNode: Node, ResolveContext } = engine.classes;
      const path = handMade(stateRegistry, engine);
      const copies = path.map((node) => new Node(node));
      const clones = path.map((node) => node.clone());
      await new ResolveContext(path).resolvePath();
      trace.log('copy', new ResolveContext(copies).injector().get('posts'));
      trace.log('clone', new ResolveContext(clones).injector().get('posts'));
    },
    expected: [
      'ran "user"',
      'ran "eager"',
      'ran "user posts"',
      'copy "user posts"',
      'clone "user posts"',
    ],
  },
  {
    label: 'adds a resolvable to a copy alone',
    run({ stateRegistry }, trace, engine) {
      register(stateRegistry, trace);
      const { Resolvable, ResolveContext } = engine.classes;
      const path = handMade(stateRegistry, engine);
      const copies = path.map((node) => node.clone());

      new ResolveContext(copies).addResolvables(
        [Resolvable.fromData('added', 1)],
        path[1].state,
      );
      trace.log('original', tokensOf(path));
      trace.log('copy', tokensOf(copies));
    },
    expected: [
      'original [["user","eager"],["posts"]]',
      'copy [["user","eager"],["posts","added"]]',
    ],
  },
  {
    label: "keeps a transition's fetched values in copies of its nodes",
    async run({ stateRegistry, stateService, globals }, trace, engine) {
      register(stateRegistry, trace);
      await stateService.go('parent.child');

      const copies = globals.successfulTransitions
        .peekTail()
        .treeChanges('to')
        .map((node) => node.clone());

      const injector = new engine.classes.ResolveContext(copies).injector();
      trace.log('posts', injector.get('posts'));
      const state = injector.get<StateDeclaration>('$state$');
      trace.log('$state$', state.name);
    },
    expected: [
      'ran "eager"',
      'ran "user"',
      'ran "user posts"',
      'posts "user posts"',
      '$state$ "parent.child"',
    ],
  },
  {
    label: 'keeps values fetched on the from path a transition retains',
    async run(router, trace, engine) {
      const { stateRegistry, stateService, transitionService } = router;
      register(stateRegistry, trace);

      const from = [
        new engine.classes.PathNode(stateRegistry.root()),
        ...handMade(stateRegistry, engine).slice(0, 1),
      ];

      await new engine.classes.ResolveContext(from).resolvePath();
      trace.log('fetched from');

      const trans = transitionService.create(
        from,
        stateService.target('parent.child'),
      );

      await trans.run();
      trace.log('user', trans.injector().get('user'));
      trace.log('from', tokensOf(trans.treeChanges('from')));
    },
    expected: [
      'ran "user"',
      'ran "eager"',
      'fetched from',
      'ran "user posts"',
      'user "user"',
      'from [[],["user","eager"]]',
    ],
  },
];

const ENGINES: readonly CoreSpecEngine[] = [coreOracle, compatRuntime];

for (const engine of ENGINES)
  describe(`differential: resolves on a hand-made PathNode on ${engine.name}`, () => {
    for (const testCase of CASES)
      it(testCase.label, async () => {
        assert.deepEqual(
          await runCoreSpec(engine, testCase),
          testCase.expected,
        );
      });
  });
