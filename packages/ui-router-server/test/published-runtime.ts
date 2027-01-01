// node --import hook for test:published-runtime: every `ui-router-runtime`
// import resolves to the ui-router-runtime-floor alias, the floor of the peer
// range, and the workspace copy may not load.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const NAME = 'ui-router-runtime';

const workspaceCopy = new URL(`../../${NAME}/`, import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    const resolved =
      specifier === NAME || specifier.startsWith(`${NAME}/`)
        ? nextResolve(`${NAME}-floor${specifier.slice(NAME.length)}`, {
            ...context,
            parentURL: import.meta.url,
          })
        : nextResolve(specifier, context);

    assert.ok(
      !resolved.url.startsWith(workspaceCopy),
      `published-runtime: ${context.parentURL} loads the workspace ${NAME}`,
    );

    return resolved;
  },
});
