import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import * as production from '../dist/index.js';

// The development build ships no declarations of its own; its exports are the production build's.
const DEVELOPMENT = '../dist/development/index.js';

// SAFETY: both builds emit from the same source, so their exports match.
const development = (await import(DEVELOPMENT)) as typeof production;

// The production build throws short codes and the development build core's messages (README: Error codes).
const BUILDS = [
  {
    build: 'production',
    runtime: production,
    duplicate: 'UIR3 a',
    unknown: 'UIR23 nowhere',
    rejection: 'INVALID',
  },
  {
    build: 'development',
    runtime: development,
    duplicate: "State 'a' is already defined",
    unknown: "No such state 'nowhere'",
    rejection: 'This transition is invalid',
  },
] as const;

for (const { build, runtime, duplicate, unknown, rejection } of BUILDS) {
  describe(`error messages (${build} build)`, () => {
    it('throws for a duplicate state', () => {
      const router = new runtime.UIRouter();
      router.stateRegistry.register({ name: 'a' });

      assert.throws(() => router.stateRegistry.register({ name: 'a' }), {
        message: duplicate,
      });
    });

    it('rejects a transition to an unknown state', async () => {
      const router = new runtime.UIRouter();
      router.stateService.defaultErrorHandler(() => undefined);

      await assert.rejects(router.stateService.transitionTo('nowhere'), {
        message: rejection,
        detail: unknown,
      });
    });
  });
}
