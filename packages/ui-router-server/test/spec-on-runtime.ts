// Runs a spec written for core on ui-router-runtime, unedited: its own @uirouter/core import becomes runtime-as-core.ts, and ui-router-runtime/compat may not load.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

import { StateObject } from 'ui-router-runtime';

import { useRouterKind } from './router-kind.ts';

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
