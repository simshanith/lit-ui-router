import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import {
  equals as coreEquals,
  Queue as CoreQueue,
  servicesPlugin,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import type { Param as CoreParam } from '@uirouter/core';

// Core's Param.toString() lives on compat.
import '../src/compat.ts';
import { Queue } from '../src/globals.ts';
import { memoryLocationPlugin } from '../src/memory-location.ts';
import { deepEquals, Param, parametersOf } from '../src/params.ts';
import { PathNode } from '../src/path.ts';
import { Rejection, RejectType } from '../src/rejection.ts';
import { UIRouter } from '../src/router.ts';
import type { StateDeclaration } from '../src/state-tree.ts';
import { TransitionHook } from '../src/transition-hook.ts';
import type { Transition } from '../src/transition.ts';
import { defaultTransOpts } from '../src/transition-service.ts';
import { drain } from '@tools/router-oracle/pipeline';

// What the pipeline's differential suites can't reach (#2636 R2b): params
// against core's own Param objects, the globals queue, the router's getters,
// the default error handler, and the deliberate divergences.

const STATES: StateDeclaration[] = [
  { name: 'p', url: '/p/:id/{n:int}?q&{flag:bool}' },
  {
    name: 'p.c',
    url: '/c?s',
    params: {
      s: { value: 'x', dynamic: true },
      plain: 'v',
      shorthand: { inherit: false },
      typed: { type: 'int', value: 1 },
      json: { type: 'json', value: { a: 1 } },
      hash: { type: 'hash', value: null },
      noInherit: { value: 'n', inherit: false },
      required: { type: 'string' },
      squashed: { value: 'd', squash: 'x' },
      squashTrue: { value: 'd', squash: true },
      squashFalse: { value: 'd', squash: false },
      squashRequired: { type: 'string', squash: 'x' },
    },
    reloadOnSearch: false,
  },
  { name: 'dyn', url: '/dyn/:d', dynamic: true },
  // Core's isDefined: null is set, and an own undefined key clears the state's default.
  {
    name: 'defined',
    url: '/defined/:d?q',
    dynamic: true,
    params: {
      d: { dynamic: null },
      q: { dynamic: undefined },
      unset: { value: 1, inherit: null },
      off: { value: 1, inherit: undefined, dynamic: false },
    },
  },
  // SAFETY: a null state-wide default, outside core's type, which core's isDefined counts as set.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- null is deliberately outside the declared boolean
  {
    name: 'nulled',
    url: '/nulled?q',
    dynamic: null,
    reloadOnSearch: false,
  } as unknown as StateDeclaration,
  {
    name: 'falsed',
    url: '/falsed?q',
    dynamic: false,
    reloadOnSearch: false,
  },
  // The types core adds beside url-matcher's, in the url; a search hash keeps its inherit: false.
  { name: 'extra', url: '/extra/{j:json}/{n:any}?{h:hash}' },
];

const LOCATIONS = { path: 0, search: 1, config: 2 } as const;

const INPUTS: unknown[] = [
  undefined,
  null,
  '',
  'x',
  '7',
  7,
  true,
  '0',
  { a: 1 },
];

/** The members core's Param and the runtime's share, location aside. */
type SharedParam = Pick<
  CoreParam,
  | 'id'
  | 'isOptional'
  | 'dynamic'
  | 'inherit'
  | 'value'
  | 'validates'
  | 'isDefaultValue'
  | 'isSearch'
  | 'squash'
  | 'toString'
> & { readonly type: { readonly name: string } };

const describeParam = (param: SharedParam, location: number) => ({
  id: param.id,
  location,
  type: param.type.name,
  isOptional: param.isOptional,
  dynamic: param.dynamic,
  inherit: param.inherit,
  isSearch: param.isSearch(),
  squash: param.squash,
  string: param.toString(),
  values: INPUTS.map((input) => {
    try {
      const value: unknown = param.value(input);

      return [value, param.validates(input), param.isDefaultValue(input)];
    } catch (error) {
      return String(error);
    }
  }),
});

describe('runtime params', () => {
  it("match core's Param for each state's own params", () => {
    const core = new CoreRouter();
    core.plugin(servicesPlugin);
    const runtime = new UIRouter();
    runtime.plugin(memoryLocationPlugin);

    for (const state of STATES) {
      // SAFETY: the declarations are core's shapes; its params type is narrower.
      core.stateRegistry.register({ ...state } as never);
      runtime.stateRegistry.register({ ...state });
    }

    for (const name of ['', ...STATES.map((state) => state.name!)]) {
      // SAFETY: core types the registered state's $$state as optional.
      const coreState = core.stateRegistry.get(name).$$state!();
      const state = runtime.stateRegistry.matcher.find(name)!;

      const expected = coreState
        .parameters({ inherit: false })
        .map((param) => describeParam(param, param.location));

      const actual = parametersOf(state, { inherit: false }).map((param) =>
        describeParam(param, LOCATIONS[param.location]),
      );

      assert.deepEqual(actual, expected, name);
      assert.deepEqual(
        parametersOf(state).map(({ id }) => id),
        coreState.parameters().map(({ id }) => id),
      );
    }
  });

  it("deepEquals matches core's equals", () => {
    const date = new Date(2020, 1, 1);
    const fn = () => 1;

    const pairs: [unknown, unknown][] = [
      [1, 1],
      [NaN, NaN],
      [null, {}],
      [{}, null],
      ['1', 1],
      [
        [1, [2]],
        [1, [2]],
      ],
      [[1], [2]],
      [[1], [1, 2]],
      [[1], { 0: 1 }],
      [new Array(2), [1, 2]],
      [[1, 2], new Array(2)],
      [new Array(2), [undefined, undefined]],
      [date, new Date(date.getTime())],
      [date, new Date(0)],
      [date, {}],
      [/a/g, /a/g],
      [/a/, /b/],
      [/a/, {}],
      [/a/, { toString: () => '/a/' }],
      [{ toString: () => '/a/' }, /a/],
      [fn, () => 1],
      [fn, fn],
      [{ a: 1 }, { a: 1 }],
      [{ a: 1 }, { a: 2 }],
      [{ a: 1 }, { a: 1, b: 2 }],
      [{ a: undefined }, {}],
    ];

    for (const [left, right] of pairs)
      assert.equal(
        deepEquals(left, right),
        // oxlint-disable-next-line typescript/no-unsafe-call -- core's d.ts types equals `any`
        coreEquals(left, right),
        `${String(left)} vs ${String(right)}`,
      );
  });

  it('compare values through the static helpers', () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin);
    router.stateRegistry.register({ ...STATES[0] });
    const params = parametersOf(router.stateRegistry.matcher.find('p')!);

    assert.deepEqual(Param.values(params), {
      '#': null,
      id: undefined,
      n: undefined,
      q: undefined,
      flag: undefined,
    });
    assert.equal(Param.equals(params, { id: '1' }, { id: '1' }), true);
    assert.equal(Param.equals(params), true);
    assert.deepEqual(
      Param.changed(params, { n: 1 }, { n: 2 }).map(({ id }) => id),
      ['n'],
    );

    const node = new PathNode(router.stateRegistry.matcher.find('p')!);
    assert.equal(node.parameter('q')?.isSearch(), true);
    assert.equal(node.parameter('nope'), undefined);
  });

  // A relaxation, as url-matcher's: core wants its ParamType class.
  it('take a plain-object type for a config param', () => {
    const router = new UIRouter();

    const type = {
      name: 'upper',
      pattern: /.*/,
      is: () => true,
      decode: String,
    };

    const declaration = {
      name: 'x',
      params: { u: { type, value: 'a' } },
    };

    router.stateRegistry.register(declaration);

    const [param] = parametersOf(router.stateRegistry.matcher.find('x')!, {
      inherit: false,
    });

    assert.equal(param.type, type);
    assert.equal(param.value(), 'a');
  });

  it("encode and decode the types core adds beside url-matcher's", () => {
    const router = new UIRouter();
    router.plugin(memoryLocationPlugin);
    router.stateRegistry.register({ ...STATES[0] });
    router.stateRegistry.register({ ...STATES[1] });

    const params = parametersOf(router.stateRegistry.matcher.find('p.c')!, {
      inherit: false,
    });

    const typed = (id: string) => params.find((param) => param.id === id)!.type;

    assert.equal(typed('plain').encode?.('a'), 'a');
    assert.equal(typed('plain').decode('a'), 'a');
    assert.equal(typed('json').encode?.({ a: 1 }), '{"a":1}');
    assert.deepEqual(typed('json').decode('{"a":1}'), { a: 1 });
    assert.equal(typed('json').is([]), true);
    assert.equal(typed('hash').encode?.(1), '1');
    // SAFETY: core's hash type decodes a null default as is.
    assert.equal(typed('hash').decode(null as never), null);
    assert.equal(typed('hash').is('a'), true);
  });

  for (const [label, params, message] of [
    ['an array param by name', { 'ids[]': 'a' }, 'Array parameters'],
    [
      'an array param by config',
      { ids: { value: [], array: true } },
      'Array parameters',
    ],
    [
      'a replace config',
      { r: { value: 'a', replace: [] } },
      "'replace' configs",
    ],
    [
      'a function default',
      { f: { value: () => 'a' } },
      'Function (injected) defaults',
    ],
    ['an unknown type', { u: { type: 'nope' } }, "Unknown type 'nope' for 'u'"],
    [
      'an invalid squash policy',
      { s: { value: 1, squash: 5 } },
      "Invalid squash policy: '5'",
    ],
  ] as const)
    it(`reject ${label} at register, leaving the state unregistered`, () => {
      const router = new UIRouter();

      assert.throws(
        () => router.stateRegistry.register({ name: 'x', params }),
        { message: new RegExp(message.replaceAll(/[()[\]]/g, '\\$&')) },
      );
      assert.equal(router.stateRegistry.get('x'), null);
    });
});

describe("differential: compat's globals queue vs @uirouter/core", () => {
  // Core's Queue and the runtime's, driven by one script; compat adds the members the globals don't use.
  // Core's onEvict returns the listener, the runtime's a deregister function.
  type SharedQueue = {
    readonly onEvict: (listener: (item: number) => void) => void;
  } & Pick<
    Queue<number>,
    | 'enqueue'
    | 'clear'
    | 'size'
    | 'remove'
    | 'dequeue'
    | 'peekHead'
    | 'peekTail'
  >;

  const script = (queue: SharedQueue) => {
    const evicted: number[] = [];
    // Core's onEvict is bound to its queue; so is the runtime's.
    const { onEvict } = queue;
    onEvict((item) => evicted.push(item));

    const head = queue.peekHead();
    queue.enqueue(1);
    queue.enqueue(2);
    queue.enqueue(3);

    const reads = [queue.size(), queue.peekHead(), queue.peekTail()];
    const removed = [queue.remove(9), queue.remove(2)];
    const dequeued = [queue.dequeue(), queue.dequeue()];
    queue.enqueue(4);

    return { head, evicted, reads, removed, dequeued, cleared: queue.clear() };
  };

  it("evicts past its limit, as core's Queue", () => {
    assert.deepEqual(
      script(new Queue<number>([], 2)),
      script(new CoreQueue<number>([], 2)),
    );
    assert.equal(new Queue().size(), new CoreQueue().size());
  });

  it('deregisters an evict listener, where core returns the listener', () => {
    const queue = new Queue<number>([], 1);
    const evicted: number[] = [];
    const off = queue.onEvict((item) => evicted.push(item));

    queue.enqueue(1);
    queue.enqueue(2);
    off();
    queue.enqueue(3);

    assert.deepEqual(evicted, [1]);
  });
});

describe('runtime router', () => {
  it("reads the globals through the state service's getters", async () => {
    const router = new UIRouter();
    router.stateRegistry.register({ name: 'a', url: '/a' });
    const { stateService } = router;

    assert.equal(stateService.current.name, '');
    assert.equal(stateService.$current, router.stateRegistry.root());

    const promise = stateService.transitionTo('a');
    await drain();
    assert.equal(stateService.transition, null);
    assert.equal((await promise).name, 'a');
    assert.deepEqual(stateService.params, { '#': null });
    assert.equal(defaultTransOpts.current(), null);

    router.dispose();
    assert.equal(stateService.defaultErrorHandler()('ignored'), undefined);
  });

  it("logs each failure in one console.error call with core's content", () => {
    const error = mock.method(console, 'error', () => undefined);
    const handler = new UIRouter().stateService.defaultErrorHandler();
    const thrown = new Error('boom');
    const errored = Rejection.errored(thrown);
    const stacked = Rejection.errored({ stack: 'a stack' });
    const aborted = Rejection.aborted();

    try {
      for (const failure of [thrown, errored, stacked, aborted, 'plain'])
        handler(failure);

      assert.deepEqual(
        error.mock.calls.map(({ arguments: args }) => args),
        [
          [thrown, thrown.stack],
          [errored.toString(), thrown.stack],
          [stacked.toString(), 'a stack'],
          [aborted.toString()],
          ['plain'],
        ],
      );
    } finally {
      error.mock.restore();
    }
  });

  it("binds each registration method, and types a transition's router as the runtime's", async () => {
    const router = new UIRouter();
    const ran: string[] = [];

    for (const name of ['a', 'b', 'c']) router.stateRegistry.register({ name });

    const { onBefore } = router.transitionService;

    onBefore({ to: 'a' }, (trans) => {
      const { onFinish } = trans;
      onFinish({}, () => void ran.push('a onFinish'));
    });

    // A hook reaches the state service through the transition (#349).
    onBefore({ to: 'c' }, (trans) => trans.router.stateService.target('b'));

    assert.equal((await router.stateService.transitionTo('a')).name, 'a');
    assert.equal((await router.stateService.transitionTo('c')).name, 'b');
    assert.deepEqual(ran, ['a onFinish']);
  });

  it('waits on a promise a result handler is given, as core does', async () => {
    const router = new UIRouter();
    router.stateRegistry.register({ name: 'a', url: '/a' });
    const { stateService, transitionService } = router;
    let step: Promise<unknown> | undefined;

    transitionService.onBefore({}, (trans) => {
      // SAFETY: a stand-in for a plugin event whose result handler gets a promise.
      const [hook] =
        // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the router field is internal to the runtime's Transition
        (trans as unknown as { router: UIRouter }).router.transitionService
          .getHooks('onBefore')
          .map((registered) => new TransitionHook(trans, null, registered));

      step = hook.handleHookResult(Promise.resolve(false));
    });

    await stateService.transitionTo('a');
    await assert.rejects(
      step!,
      (rejection: Rejection) => rejection.type === RejectType.ABORTED,
    );
  });

  // Core's constructor leaves the onCreate chain's rejection unhandled here.
  for (const [label, hook] of [
    ['aborts', (trans: Transition) => trans.abort()],
    ['disposes the router', (trans: Transition) => trans.router.dispose()],
  ] as const)
    it(`leaves no unhandled rejection when an onCreate hook ${label}`, async () => {
      const router = new UIRouter();
      router.stateRegistry.register({ name: 'a', url: '/a' });
      const unhandled: unknown[] = [];
      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- node reports any rejection reason
      const listener = (reason: unknown) => unhandled.push(reason);
      process.on('unhandledRejection', listener);

      try {
        // Before the globals hook, whose not-current rejection core leaves unhandled.
        router.transitionService.onCreate({}, hook, { priority: 1 });

        await assert.rejects(
          router.stateService.transitionTo('a'),
          (rejection: Rejection) => rejection.type === RejectType.ABORTED,
        );
        await drain();
        assert.deepEqual(unhandled, []);
      } finally {
        process.off('unhandledRejection', listener);
      }
    });

  it("logs an async onCreate rejection through the default error handler, as core's LOG_REJECTED_RESULT", async () => {
    const router = new UIRouter();
    router.stateRegistry.register({ name: 'a' });
    const thrown = new Error('async onCreate');
    const logged: unknown[] = [];
    router.stateService.defaultErrorHandler((error) =>
      logged.push(
        error instanceof Rejection ? [error.type, error.detail] : error,
      ),
    );
    router.transitionService.onCreate({}, () => Promise.reject(thrown));

    await router.stateService.transitionTo('a');
    await drain();

    assert.equal(router.globals.current.name, 'a');
    assert.deepEqual(logged, [[RejectType.ERROR, thrown]]);
  });
});
