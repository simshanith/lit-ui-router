// Runs a spec written for core on ui-router-runtime, unedited: its own @uirouter/core import becomes runtime-as-core.ts, and ui-router-runtime/compat may not load.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

import { StateObject } from 'ui-router-runtime';

import { useRouterKind } from './router-kind.ts';

const headlessRuntime = new URL('../src/headless-runtime.ts', import.meta.url)
  .href;

const runtimeAsCore = new URL('runtime-as-core.ts', import.meta.url).href;

/** Imports the spec, a sibling of this file, with its core import swapped. */
export const importOnRuntime = async (spec: string): Promise<void> => {
  const file = new URL(spec, import.meta.url).href;

  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier === '@uirouter/core' && context.parentURL === file)
        return { url: runtimeAsCore, shortCircuit: true };

      const resolved = nextResolve(specifier, context);

      assert.doesNotMatch(
        resolved.url,
        /ui-router-runtime\/dist\/(?:.*\/)?compat\.js$/,
        `${context.parentURL} loads ui-router-runtime/compat`,
      );

      return resolved;
    },
  });

  useRouterKind('ui-router-runtime');
  await import(file);

  // Compat patches this method onto the class.
  assert.equal('parameters' in StateObject.prototype, false);
};

/** Imports the spec with its `../src/headless.ts` import swapped for the runtime's entry; its router kind is the caller's to choose. */
export const importOnHeadlessRuntime = async (spec: string): Promise<void> => {
  const file = new URL(spec, import.meta.url).href;
  let swapped = false;

  registerHooks({
    resolve(specifier, context, nextResolve) {
      if (specifier !== '../src/headless.ts' || context.parentURL !== file)
        return nextResolve(specifier, context);

      swapped = true;

      return { url: headlessRuntime, shortCircuit: true };
    },
  });

  await import(file);

  assert.ok(swapped, `${spec} imports no ../src/headless.ts`);
};
