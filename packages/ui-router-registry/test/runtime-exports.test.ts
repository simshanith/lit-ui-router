import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

// A type can't list a module's type exports, so the compiler reads both entries.

const entry = (name: string): string =>
  fileURLToPath(new URL(`../src/${name}.ts`, import.meta.url));

const program = ts.createProgram([entry('index'), entry('runtime')], {
  module: ts.ModuleKind.ES2022,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  noEmit: true,
  types: [],
});

const checker = program.getTypeChecker();

const resolve = (symbol: ts.Symbol): ts.Symbol =>
  symbol.flags & ts.SymbolFlags.Alias
    ? checker.getAliasedSymbol(symbol)
    : symbol;

const exportsOf = (name: string): Map<string, ts.Symbol> => {
  const source = program.getSourceFile(entry(name));
  const symbol = source && checker.getSymbolAtLocation(source);
  assert.ok(symbol, `${name}.ts is a module`);

  return new Map(
    checker
      .getExportsOfModule(symbol)
      .map((exported) => [exported.name, resolve(exported)]),
  );
};

const root = exportsOf('index');

const runtime = exportsOf('runtime');

const SRC = fileURLToPath(new URL('../src/', import.meta.url));

// The runtime's own versions read these only once states are registered, past their core fallback.
const PAST_FALLBACK = new Set(
  ['ParamArgs', 'ParamsOf', 'ResolvedParamsOf'].map((name) => root.get(name)),
);

/** The `@uirouter/core` names a type's declarations reach through this package's source. */
const coreNamesIn = (type: ts.Symbol): string[] => {
  const seen = new Set([type]);
  const names = new Set<string>();

  const visit = (node: ts.Node): void => {
    const found = ts.isIdentifier(node) && checker.getSymbolAtLocation(node);

    if (found) {
      const symbol = resolve(found);

      if (!PAST_FALLBACK.has(symbol)) seen.add(symbol);
    }

    ts.forEachChild(node, visit);
  };

  for (const symbol of seen) {
    for (const declaration of symbol.declarations ?? []) {
      const { fileName } = declaration.getSourceFile();

      if (fileName.includes('/@uirouter/core/')) names.add(symbol.name);
      else if (fileName.startsWith(SRC)) visit(declaration);
    }
  }

  return [...names];
};

// Each names core's `Transition`, which the runtime's never matches.
const ROOT_ONLY = ['RegisteredRouteTypes', 'TypedRouteSnapshot'];

// What a coreless app's declarations name through the root. The runtime entry has the runtime's own types instead.
const STAND_INS = [...root.keys()].filter((name) =>
  /^(Fallback|Router)[A-Z]/.test(name),
);

describe('ui-router-registry/runtime', () => {
  it("exports the root's types, so moving a file to it is one specifier change", () => {
    assert.deepEqual(
      new Set([...runtime.keys(), ...ROOT_ONLY, ...STAND_INS]),
      new Set(root.keys()),
    );
  });

  for (const [name, type] of runtime) {
    it(`${name} names no @uirouter/core type`, () => {
      assert.deepEqual(coreNamesIn(type), []);
    });
  }

  it('leaves the stand-ins on the root, which exports each by name', () => {
    assert.deepEqual(STAND_INS.sort(), [
      'FallbackHrefOptions',
      'FallbackStateDeclaration',
      'FallbackStateObject',
      'FallbackStateOrName',
      'FallbackStateService',
      'FallbackTargetState',
      'FallbackTransition',
      'FallbackTransitionOptions',
      'FallbackTransitionPromise',
      'RouterParam',
      'RouterParams',
      'RouterRejection',
    ]);
  });

  for (const name of ROOT_ONLY) {
    it(`${name} stays on the root, as it names core's Transition`, () => {
      const type = root.get(name);
      assert.ok(type);
      assert.ok(coreNamesIn(type).includes('Transition'));
    });
  }
});
