import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { EngineParts, EngineTarget } from '@tools/router-oracle/parts';
import { gate, partsOf } from '@tools/router-oracle/engines';
import { ENGINES } from './engines.ts';
import type { EngineState } from '@tools/router-oracle/engines';

// TargetState's half of the #2636 R2a oracle: a target resolved against the
// state tree, its validity and its copies, recorded from @uirouter/core.

interface TargetCase {
  label: string;
  run(parts: EngineParts): object;
  expected: object;
}

const STATES: EngineState[] = [
  { name: 'a', url: '/a' },
  { name: 'a.b', url: '/b' },
  { name: 'a.c', url: '/c' },
  { name: 'd', url: '/d/:id' },
];

const withStates = (parts: EngineParts) => {
  for (const state of STATES) parts.stateRegistry.register({ ...state });

  return parts;
};

const summary = (target: EngineTarget) => ({
  name: target.name(),
  params: target.params(),
  exists: target.exists(),
  valid: target.valid(),
  error: target.error(),
  state: target.state()?.name,
  $state: target.$state()?.name,
  string: target.toString(),
});

// A thrown error's message, compared across engines.
const thrown = (run: () => void): string => {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }

  return 'no error';
};

const cases: TargetCase[] = [
  {
    label: 'a registered target',
    run(parts) {
      const { target, stateRegistry } = withStates(parts);
      const params = { id: '1' };
      const options = { inherit: false };
      const built = target('d', params, options);

      return {
        ...summary(built),
        identifier: built.identifier(),
        paramsCopied: built.params() !== params,
        options: built.options(),
        optionsCopied: built.options() !== options,
        declaration: built.state() === stateRegistry.get('d'),
      };
    },
    expected: {
      name: 'd',
      params: { id: '1' },
      exists: true,
      valid: true,
      error: undefined,
      state: 'd',
      $state: 'd',
      string: `'d'{"id":"1"}`,
      identifier: 'd',
      paramsCopied: true,
      options: { inherit: false },
      optionsCopied: true,
      declaration: true,
    },
  },
  {
    label: 'an unregistered target',
    run: (parts) => summary(withStates(parts).target('nope', null, null)),
    expected: {
      name: 'nope',
      params: {},
      exists: false,
      valid: false,
      error: "No such state 'nope'",
      state: undefined,
      $state: undefined,
      string: `'nope'{}`,
    },
  },
  {
    label: 'relative targets',
    run(parts) {
      const { target } = withStates(parts);

      const relative = (name: string, base: string | EngineState) =>
        summary(target(name, {}, { relative: base }));

      return {
        child: relative('.b', 'a'),
        sibling: relative('^.c', 'a.b'),
        parent: relative('^', 'a.b'),
        absolute: relative('d', 'a'),
        unresolved: relative('nope', 'a'),
        unresolvedFromDeclaration: relative('nope', { name: 'a' }),
        unresolvedFromNameless: relative('nope', {}),
        unresolvedFromRoot: summary(
          target('nope', {}, { relative: parts.stateObject('') }),
        ),
      };
    },
    expected: {
      child: {
        name: 'a.b',
        params: {},
        exists: true,
        valid: true,
        error: undefined,
        state: 'a.b',
        $state: 'a.b',
        string: `'a.b'{}`,
      },
      sibling: {
        name: 'a.c',
        params: {},
        exists: true,
        valid: true,
        error: undefined,
        state: 'a.c',
        $state: 'a.c',
        string: `'a.c'{}`,
      },
      parent: {
        name: 'a',
        params: {},
        exists: true,
        valid: true,
        error: undefined,
        state: 'a',
        $state: 'a',
        string: `'a'{}`,
      },
      absolute: {
        name: 'd',
        params: {},
        exists: true,
        valid: true,
        error: undefined,
        state: 'd',
        $state: 'd',
        string: `'d'{}`,
      },
      unresolved: {
        name: 'nope',
        params: {},
        exists: false,
        valid: false,
        error: "Could not resolve 'nope' from state 'a'",
        state: undefined,
        $state: undefined,
        string: `'nope'{}`,
      },
      unresolvedFromDeclaration: {
        name: 'nope',
        params: {},
        exists: false,
        valid: false,
        error: "Could not resolve 'nope' from state 'a'",
        state: undefined,
        $state: undefined,
        string: `'nope'{}`,
      },
      unresolvedFromNameless: {
        name: 'nope',
        params: {},
        exists: false,
        valid: false,
        error: "Could not resolve 'nope' from state '[object Object]'",
        state: undefined,
        $state: undefined,
        string: `'nope'{}`,
      },
      unresolvedFromRoot: {
        name: 'nope',
        params: {},
        exists: false,
        valid: false,
        error: "Could not resolve 'nope' from state ''",
        state: undefined,
        $state: undefined,
        string: `'nope'{}`,
      },
    },
  },
  {
    label: 'relative names without a usable base throw',
    run(parts) {
      const { target } = withStates(parts);

      return {
        noBase: thrown(() => target('.b')),
        // Core throws a TypeError reading the missing base's name; ours names the path and base.
        unknownBase:
          thrown(() => target('.b', {}, { relative: 'nope' })) !== 'no error',
        aboveRoot: thrown(() => target('^.^', {}, { relative: 'a' })),
      };
    },
    expected: {
      noBase: "No reference point given for path '.b'",
      unknownBase: true,
      aboveRoot: "Path '^.^' not valid for state 'a'",
    },
  },
  {
    label: 'declarations as identifiers',
    run(parts) {
      const { target, stateRegistry } = withStates(parts);
      // SAFETY: get() returns the registered declaration itself.
      const a = stateRegistry.get('a') as EngineState;
      // SAFETY: as above, for the root.
      const root = stateRegistry.get('') as EngineState;
      const stranger = { name: 'z' };
      const lookalike = { name: 'a' };

      return {
        byDeclaration: summary(target(a)),
        identifierKept: target(a).identifier() === a,
        // Core falls back to the identifier when the state's name is empty.
        rootName: target(root).name() === root,
        rootValid: target(root).valid(),
        rootByName: summary(target('')),
        strangerName: target(stranger).name() === stranger,
        strangerError: target(stranger).error(),
        lookalike: target(lookalike).exists(),
      };
    },
    expected: {
      byDeclaration: {
        name: 'a',
        params: {},
        exists: true,
        valid: true,
        error: undefined,
        state: 'a',
        $state: 'a',
        string: `'a'{}`,
      },
      identifierKept: true,
      rootName: true,
      rootValid: true,
      rootByName: {
        name: '',
        params: {},
        exists: true,
        valid: true,
        error: undefined,
        state: '',
        $state: '',
        string: `''{}`,
      },
      strangerName: true,
      strangerError: "No such state '[object Object]'",
      lookalike: false,
    },
  },
  {
    label: 'withState, withParams and withOptions copy',
    run(parts) {
      const { target } = withStates(parts);
      const original = target('d', { id: '1', q: 'x' }, { inherit: true });

      const read = (each: EngineTarget) => ({
        name: each.name(),
        params: each.params(),
        options: each.options(),
      });

      return {
        withState: read(original.withState('a.b')),
        withUnknownState: original.withState('nope').valid(),
        merged: read(original.withParams({ id: '2' })),
        replaced: read(original.withParams({ id: '3' }, true)),
        mergedOptions: read(original.withOptions({ location: 'replace' })),
        replacedOptions: read(original.withOptions({ location: false }, true)),
        original: read(original),
        relativeCarried: original
          .withOptions({ relative: 'a' })
          .withState('.c')
          .name(),
      };
    },
    expected: {
      withState: {
        name: 'a.b',
        params: { id: '1', q: 'x' },
        options: { inherit: true },
      },
      withUnknownState: false,
      merged: {
        name: 'd',
        params: { id: '2', q: 'x' },
        options: { inherit: true },
      },
      replaced: { name: 'd', params: { id: '3' }, options: { inherit: true } },
      mergedOptions: {
        name: 'd',
        params: { id: '1', q: 'x' },
        options: { inherit: true, location: 'replace' },
      },
      replacedOptions: {
        name: 'd',
        params: { id: '1', q: 'x' },
        options: { location: false },
      },
      original: {
        name: 'd',
        params: { id: '1', q: 'x' },
        options: { inherit: true },
      },
      relativeCarried: 'a.c',
    },
  },
  // Core's stringify quotes null/undefined; runtime uses compact JSON.stringify (#2636).
  {
    label: 'toString spells out params',
    run: ({ target }) => ({
      string: target('nope', {
        c: ['x', 1],
        d: { e: true },
      }).toString(),
    }),
    expected: {
      string: `'nope'{"c":["x",1],"d":{"e":true}}`,
    },
  },
  {
    label: 'isDef',
    run({ isTargetDef }) {
      const values: unknown[] = [
        { state: 'a' },
        { state: { name: 'a' } },
        { state: { name: '' } },
        { state: '' },
        { state: {} },
        { state: null },
        { state: 7 },
        {},
        null,
        undefined,
        'a',
      ];

      // Core returns the falsy value it stopped at; ours returns false, its declared boolean.
      return { defs: values.map((value) => Boolean(isTargetDef(value))) };
    },
    expected: {
      defs: [
        true,
        true,
        true,
        false,
        false,
        false,
        false,
        false,
        false,
        false,
        false,
      ],
    },
  },
];

for (const engine of ENGINES) {
  describe(`differential: TargetState on ${engine.name}`, () => {
    for (const { label, run, expected } of cases) {
      it(label, gate(engine, ['stateTree', 'targetState']), () => {
        assert.deepEqual(run(partsOf(engine)), expected);
      });
    }
  });
}
