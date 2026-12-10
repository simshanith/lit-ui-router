import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { gate, partsOf } from '@tools/router-oracle/engines';
import type { EngineRejection } from '@tools/router-oracle/engines';

import { ENGINES } from './engines.ts';

// What @repo/router-events relies on to recognise each engine's rejections
// and targets without instanceof (#2667): the transition promise and
// trans.error() carry the Rejection a hook threw, a TargetState has name(),
// and a thrown Rejection carries the brand or exactly core's own fields.

const BRAND = Symbol.for('@uirouter/rejection');

for (const engine of ENGINES) {
  describe(engine.name, () => {
    it(
      'rejects the transition promise with the Rejection a hook threw',
      gate(engine, ['rejection', 'transitions']),
      async () => {
        const { Rejection } = partsOf(engine);
        const router = engine.create();
        const thrown = Rejection.errored(new TypeError('hook'));
        let failed: EngineRejection | undefined;

        router.stateRegistry.register({ name: 'x', url: '/x' });
        router.stateService.defaultErrorHandler(() => {});
        router.transitionService.onStart({ to: 'x' }, () => {
          // oxlint-disable-next-line typescript/only-throw-error -- a hook throwing its core's Rejection is the case under test
          throw thrown;
        });
        router.transitionService.onError({}, (trans) => {
          failed = trans.error();
        });

        await assert.rejects(router.stateService.go('x'), (error) => {
          assert.equal(error, thrown);

          return true;
        });
        assert.equal(failed, thrown);
        router.dispose();
      },
    );

    it(
      'wraps an Error a hook threw in an ERROR Rejection',
      gate(engine, ['rejection', 'transitions']),
      async () => {
        const { Rejection, RejectType } = partsOf(engine);
        const router = engine.create();
        const thrown = new RangeError('hook');

        router.stateRegistry.register({ name: 'x', url: '/x' });
        router.stateService.defaultErrorHandler(() => {});
        router.transitionService.onStart({ to: 'x' }, () => {
          throw thrown;
        });

        await assert.rejects(router.stateService.go('x'), (error) => {
          assert.ok(error instanceof Rejection);
          assert.equal(error.type, RejectType.ERROR);
          assert.equal(error.detail, thrown);

          return true;
        });
        router.dispose();
      },
    );

    it(
      'gives a TargetState a name() a target literal never declares',
      gate(engine, ['transitions']),
      () => {
        const router = engine.create();
        router.stateRegistry.register({ name: 'x', url: '/x' });

        const target = router.stateService.target('x');

        assert.equal('name' in target, true);
        assert.equal(target.name(), 'x');
        router.dispose();
      },
    );
  });
}

describe('a thrown Rejection', () => {
  const [oracle, , runtime] = ENGINES;
  assert.ok(oracle && runtime);

  const { Rejection: CoreRejection } = partsOf(oracle);
  const { Rejection } = partsOf(runtime);

  it('carries the brand on the runtime, off its own keys', () => {
    const rejection = Rejection.errored('x');

    assert.equal(BRAND in rejection, true);
    assert.equal(Object.hasOwn(rejection, BRAND), false);
    assert.equal(BRAND in CoreRejection.errored('x'), false);
  });

  it("has exactly core's own keys on either engine", () => {
    for (const make of ['errored', 'redirected'] as const) {
      assert.deepEqual(
        Object.keys(Rejection[make]('x')),
        Object.keys(CoreRejection[make]('x')),
      );
    }
  });
});
