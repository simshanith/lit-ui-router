// Runs headless-guards.runtime.differential.test.ts with every runtime import on the ui-router-runtime-floor alias, the floor of the peer range.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const NAME = 'ui-router-runtime';

const workspaceCopy = new URL(`../../${NAME}/`, import.meta.url).href;

let swapped = 0;

registerHooks({
  resolve(specifier, context, nextResolve) {
    const isRuntime = specifier === NAME || specifier.startsWith(`${NAME}/`);

    const resolved = isRuntime
      ? nextResolve(`${NAME}-floor${specifier.slice(NAME.length)}`, {
          ...context,
          parentURL: import.meta.url,
        })
      : nextResolve(specifier, context);

    if (isRuntime) swapped += 1;

    assert.ok(
      !resolved.url.startsWith(workspaceCopy),
      `${context.parentURL} loads the workspace ${NAME}`,
    );

    return resolved;
  },
});

await import('./headless-guards.runtime.differential.test.ts');

assert.ok(swapped > 0);
