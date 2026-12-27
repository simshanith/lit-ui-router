import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import * as production from '../dist/index.js';
import * as productionMatcher from '../dist/url-matcher.js';

// The development build ships no declarations of its own; its exports are the production build's.
const DEVELOPMENT = '../dist/development/index.js';

const DEVELOPMENT_MATCHER = '../dist/development/url-matcher.js';

// SAFETY: both builds emit from the same source, so their exports match.
const development = (await import(DEVELOPMENT)) as typeof production;

// SAFETY: as above, for the url-matcher entry and its inlined @repo/router-url source.
const developmentMatcher = (await import(
  DEVELOPMENT_MATCHER
)) as typeof productionMatcher;

// The production build throws short codes and the development build core's messages (README: Development and production builds).
const BUILDS = [
  {
    build: 'production',
    runtime: production,
    matcher: productionMatcher,
    squash: 'UIR42',
    duplicate: 'UIR3 a',
    unknown: 'UIR23 nowhere',
    rejection: 'INVALID',
    printed: /^Transition Rejection\(\$id: \d+ type: 4, message: INVALID\)$/,
  },
  {
    build: 'development',
    runtime: development,
    matcher: developmentMatcher,
    squash:
      'Invalid squash policy: 5. Valid policies: false, true, arbitrary-string',
    duplicate: "State 'a' is already defined",
    unknown: "No such state 'nowhere'",
    rejection: 'This transition is invalid',
    printed:
      /^Transition Rejection\(\$id: \d+ type: 4, message: This transition is invalid, detail: No such state 'nowhere'\)$/,
  },
] as const;

for (const {
  build,
  runtime,
  matcher,
  squash,
  duplicate,
  unknown,
  rejection,
  printed,
} of BUILDS) {
  describe(`error messages (${build} build)`, () => {
    it('throws for a duplicate state', () => {
      const router = new runtime.UIRouter();
      router.stateRegistry.register({ name: 'a' });

      assert.throws(() => router.stateRegistry.register({ name: 'a' }), {
        message: duplicate,
      });
    });

    it('throws from the shared url matcher', () => {
      assert.throws(
        () =>
          // oxlint-disable-next-line anti-slop/no-reflect-apply -- an invalid policy on purpose, past the type the matcher validates at runtime
          Reflect.apply(matcher.urlMatcherFactory, undefined, [
            { defaultSquashPolicy: 5 },
          ]),
        { message: squash },
      );
    });

    it('rejects a transition to an unknown state', async () => {
      const router = new runtime.UIRouter();
      router.stateService.defaultErrorHandler(() => undefined);

      await assert.rejects(router.stateService.transitionTo('nowhere'), {
        message: rejection,
        detail: unknown,
      });
    });

    it('prints a rejection', async () => {
      const router = new runtime.UIRouter();
      router.stateService.defaultErrorHandler(() => undefined);

      await assert.rejects(
        router.stateService.transitionTo('nowhere'),
        (error) => {
          assert.match(String(error), printed);

          return true;
        },
      );
    });
  });
}
