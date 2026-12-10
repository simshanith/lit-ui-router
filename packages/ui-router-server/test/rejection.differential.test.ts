import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type {
  EngineParts,
  EngineRejectionInstance,
} from '@tools/router-oracle/parts';
import { gate, partsOf } from '@tools/router-oracle/engines';
import { ENGINES } from './runtime-engines.ts';

// Rejection's half of the #2636 R2a oracle: the reject types, factories,
// normalize, the promise form and toString, recorded from @uirouter/core.

interface RejectionCase {
  label: string;
  run(parts: EngineParts): object | Promise<object>;
  expected: object;
}

const describeRejection = (
  { RejectType }: EngineParts,
  rejection: EngineRejectionInstance,
) => ({
  type: RejectType[rejection.type],
  message: rejection.message,
  redirected: rejection.redirected,
});

// $id counts every Rejection the module made, so the suites compare the rest;
// type stripping leaves blanks where a function source's annotations were.
const normalize = (text: string) =>
  text.replaceAll(/\$id: \d+/g, '$id: N').replaceAll(/ {2,}/g, '');

interface Circular {
  n: number;
  self?: Circular;
}

class Named {
  toString() {
    return 'Named!';
  }
}

const cases: RejectionCase[] = [
  {
    label: 'reject types',
    run: ({ RejectType }) => ({
      names: [2, 3, 4, 5, 6].map((type) => RejectType[type]),
      values: [
        RejectType.SUPERSEDED,
        RejectType.ABORTED,
        RejectType.INVALID,
        RejectType.IGNORED,
        RejectType.ERROR,
      ],
    }),
    expected: {
      names: ['SUPERSEDED', 'ABORTED', 'INVALID', 'IGNORED', 'ERROR'],
      values: [2, 3, 4, 5, 6],
    },
  },
  {
    label: 'factories',
    run(parts) {
      const { Rejection } = parts;
      const detail = { why: 'because' };

      const made = {
        superseded: Rejection.superseded(detail),
        supersededFlagOff: Rejection.superseded(detail, { redirected: false }),
        supersededFlagOn: Rejection.superseded(detail, { redirected: true }),
        redirected: Rejection.redirected(detail),
        invalid: Rejection.invalid(detail),
        ignored: Rejection.ignored(detail),
        aborted: Rejection.aborted(detail),
        errored: Rejection.errored(detail),
        bare: Rejection.aborted(),
      };

      return Object.fromEntries(
        Object.entries(made).map(([name, rejection]) => [
          name,
          {
            ...describeRejection(parts, rejection),
            sameDetail: rejection.detail === detail,
          },
        ]),
      );
    },
    expected: {
      superseded: {
        type: 'SUPERSEDED',
        message: 'The transition has been superseded by a different transition',
        redirected: undefined,
        sameDetail: true,
      },
      supersededFlagOff: {
        type: 'SUPERSEDED',
        message: 'The transition has been superseded by a different transition',
        redirected: undefined,
        sameDetail: true,
      },
      supersededFlagOn: {
        type: 'SUPERSEDED',
        message: 'The transition has been superseded by a different transition',
        redirected: true,
        sameDetail: true,
      },
      redirected: {
        type: 'SUPERSEDED',
        message: 'The transition has been superseded by a different transition',
        redirected: true,
        sameDetail: true,
      },
      invalid: {
        type: 'INVALID',
        message: 'This transition is invalid',
        redirected: undefined,
        sameDetail: true,
      },
      ignored: {
        type: 'IGNORED',
        message: 'The transition was ignored',
        redirected: undefined,
        sameDetail: true,
      },
      aborted: {
        type: 'ABORTED',
        message: 'The transition has been aborted',
        redirected: undefined,
        sameDetail: true,
      },
      errored: {
        type: 'ERROR',
        message: 'The transition errored',
        redirected: undefined,
        sameDetail: true,
      },
      bare: {
        type: 'ABORTED',
        message: 'The transition has been aborted',
        redirected: undefined,
        sameDetail: false,
      },
    },
  },
  {
    label: 'the constructor, and $id counting up',
    run(parts) {
      const { Rejection, RejectType } = parts;
      const first = new Rejection(RejectType.IGNORED, 'custom', 7);
      const second = new Rejection(RejectType.ERROR);

      return {
        first: { ...describeRejection(parts, first), detail: first.detail },
        second: describeRejection(parts, second),
        step: second.$id - first.$id,
        isRejection: first instanceof Rejection,
      };
    },
    expected: {
      first: {
        type: 'IGNORED',
        message: 'custom',
        redirected: undefined,
        detail: 7,
      },
      second: { type: 'ERROR', message: undefined, redirected: undefined },
      step: 1,
      isRejection: true,
    },
  },
  {
    label: 'normalize',
    run(parts) {
      const { Rejection } = parts;
      const aborted = Rejection.aborted();
      const error = new Error('boom');
      const wrapped = Rejection.normalize(error);

      return {
        passthrough: Rejection.normalize(aborted) === aborted,
        wrapped: describeRejection(parts, wrapped),
        wrappedDetail: wrapped.detail === error,
        nothing: describeRejection(parts, Rejection.normalize()),
      };
    },
    expected: {
      passthrough: true,
      wrapped: {
        type: 'ERROR',
        message: 'The transition errored',
        redirected: undefined,
      },
      wrappedDetail: true,
      nothing: {
        type: 'ERROR',
        message: 'The transition errored',
        redirected: undefined,
      },
    },
  },
  {
    label: 'toPromise and isRejectionPromise',
    async run({ Rejection }) {
      const rejection = Rejection.invalid('bad');
      const promise = rejection.toPromise();
      const plain = Promise.reject(new Error('plain'));
      plain.catch(() => undefined);
      let settled: unknown;

      try {
        await promise;
      } catch (error) {
        settled = error;
      }

      // Core returns a falsy input as is; ours returns false, its declared boolean.
      // oxlint-disable-next-line anti-slop/no-unknown-parameters -- any value, as core's guard takes one
      const is = (value: unknown) =>
        Boolean(Rejection.isRejectionPromise(value));

      return {
        rejectsWithItself: settled === rejection,
        carries:
          '_transitionRejection' in promise &&
          promise._transitionRejection === rejection,
        promise: is(promise),
        thenable: is({
          then: () => undefined,
          _transitionRejection: rejection,
        }),
        plain: is(plain),
        bare: is(rejection),
        notThenable: is({ then: 1, _transitionRejection: rejection }),
        nothing: [is(null), is(undefined), is(0)],
      };
    },
    expected: {
      rejectsWithItself: true,
      carries: true,
      promise: true,
      thenable: true,
      plain: false,
      bare: false,
      notThenable: false,
      nothing: [false, false, false],
    },
  },
  {
    label: 'toString',
    run({ Rejection, target, stateRegistry }) {
      stateRegistry.register({ name: 'a', url: '/a' });
      const circular: Circular = { n: 1 };
      circular.self = circular;
      // SAFETY: Object.create(null) returns an object with no prototype, so no toString.
      const bare = Object.assign(Object.create(null) as object, { x: 1 });

      function named(first: number, second: number) {
        return first + second;
      }

      // An anonymous function expression whose name the binding infers.
      const inferred = function (value: number) {
        return value;
      };

      const details: unknown[] = [
        undefined,
        null,
        0,
        '',
        'oops',
        42,
        true,
        new Error('boom'),
        new Named(),
        target('a', { id: '1' }),
        { a: 1, b: undefined, c: null, d: [1, 'x'] },
        circular,
        { pending: Promise.resolve(1).then(() => 1) },
        { fn: named },
        { arrow: (value: number) => value },
        // oxlint-disable-next-line prefer-arrow-callback -- an anonymous function expression is the case
        {
          anonymous: [
            function (value: number) {
              return value;
            },
          ][0],
        },
        { injectable: ['dep', (dep: string) => dep] },
        { strings: ['a', 'b'] },
        Rejection.aborted('inner'),
        [],
        { inferred },
        { nested: new Named(), date: new Date(0) },
        { bare },
        { notInjectable: [1, (value: number) => value], tail: ['a', 1] },
      ];

      return {
        strings: details.map((detail) =>
          normalize(Rejection.errored(detail).toString()),
        ),
      };
    },
    expected: {
      strings: [
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: undefined)',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: "null")',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: 0)',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: "")',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: oops)',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: 42)',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: true)',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: Error: boom)',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: Named!)',
        `Transition Rejection($id: N type: 6, message: The transition errored, detail: 'a'{"id":"1"})`,
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: {"a":1,"b":"undefined","c":"null","d":[1,"x"]})',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: {"n":1,"self":"[circular ref]"})',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: {"pending":"[Promise]"})',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: {"fn":"function named(first, second)"})',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: {"arrow":"(value) => value"})',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: {"anonymous":"function (value) {\\nreturn value;\\n}"})',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: {"injectable":"(dep) => dep"})',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: {"strings":["a","b"]})',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: Transition Rejection($id: N type: 3, message: The transition has been aborted, detail: inner))',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: )',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: {"inferred":"function inferred(value) {\\nreturn value;\\n}"})',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: {"nested":"Named!","date":"1970-01-01T00:00:00.000Z"})',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: {"bare":{"x":1}})',
        'Transition Rejection($id: N type: 6, message: The transition errored, detail: {"notInjectable":[1,"(value) => value"],"tail":["a",1]})',
      ],
    },
  },
];

for (const engine of ENGINES) {
  describe(`differential: Rejection on ${engine.name}`, () => {
    for (const { label, run, expected } of cases) {
      it(label, gate(engine, ['rejection']), async () => {
        assert.deepEqual(await run(partsOf(engine)), expected);
      });
    }
  });
}
