// A `node --import` hook: every request for `@uirouter/core` throws, and is listed.
import { registerHooks } from 'node:module';

export const coreRequests: string[] = [];

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!/^@uirouter\/core(\/|$)/.test(specifier))
      return nextResolve(specifier, context);

    // Throws node's own error instead if core is not installed, so the test shows that it is.
    nextResolve(specifier, context);
    coreRequests.push(`${specifier} from ${context.parentURL}`);

    throw new Error(`blocked ${specifier}`);
  },
});
