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

const exportsOf = (name: string): Set<string> => {
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(entry(name));
  const symbol = source && checker.getSymbolAtLocation(source);
  assert.ok(symbol, `${name}.ts is a module`);

  return new Set(
    checker.getExportsOfModule(symbol).map((exported) => exported.name),
  );
};

// Each names core's `Transition`, which the runtime's never matches.
const ROOT_ONLY = ['RegisteredRouteTypes', 'TypedRouteSnapshot'];

describe('ui-router-registry/runtime', () => {
  it("exports the root's types, so moving a file to it is one specifier change", () => {
    assert.deepEqual(
      new Set([...exportsOf('runtime'), ...ROOT_ONLY]),
      exportsOf('index'),
    );
  });

  it('leaves out the types that name a core type', () => {
    const runtime = exportsOf('runtime');

    assert.deepEqual(
      ROOT_ONLY.filter((name) => runtime.has(name)),
      [],
    );
  });
});
