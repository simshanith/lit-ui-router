import assert from 'node:assert/strict';
import { it } from 'node:test';

import { Effect, Fiber, Layer } from 'effect';
import { TestClock } from 'effect/testing';

import { type Answer, fakeHttp, fixtureNames } from './fixture-http.ts';
import { Ledger } from './ledger.ts';

const NPM = 'https://registry.npmjs.org/ui-router-effect';

const VERSION = 'https://lit-ui-router.dev/releases/ui-router-effect/0.7.1/';

const withHttp = (http: ReturnType<typeof fakeHttp>, names = fixtureNames) =>
  Ledger.layer(names).pipe(Layer.provide(http.layer));

it('lists each package with its releases newest first, and skips one npm lacks', () =>
  Effect.gen(function* () {
    const packages = yield* (yield* Ledger).packages;

    assert.deepEqual(
      packages.map(({ name, latest }) => `${name}@${latest.version}`),
      [
        'lit-ui-router@1.32.0',
        'lit-ui-router-mobx@2.1.0',
        'ui-router-effect@0.7.1',
        'ui-router-runtime@0.10.2',
      ],
    );
    assert.deepEqual(
      packages[2]?.releases.map(({ version }) => version),
      ['0.7.1', '0.7.0', '0.6.0', '0.5.1'],
    );
  }).pipe(
    Effect.provide(
      withHttp(fakeHttp(), ['not-published-yet', ...fixtureNames]),
    ),
    Effect.runPromise,
  ));

it('asks for each document once, as JSON, with a generic user agent and no trace headers', () => {
  const http = fakeHttp();

  return Effect.gen(function* () {
    const ledger = yield* Ledger;

    yield* ledger.packages;
    yield* ledger.packages;
    yield* ledger.version('ui-router-effect', '0.7.1');
    yield* ledger.version('ui-router-effect', '0.7.1');

    assert.equal(http.requests.length, fixtureNames.length + 1);

    for (const { method, headers } of http.requests) {
      assert.equal(method, 'GET');
      assert.deepEqual(
        { ...headers },
        { accept: 'application/json', 'user-agent': 'ledger-tui' },
      );
    }
  }).pipe(Effect.provide(withHttp(http)), Effect.runPromise);
});

const failures: [string, Answer, string][] = [
  ['a dead connection', 'offline', 'no connection'],
  ['an outage', () => new Response('', { status: 503 }), 'HTTP 503'],
  ['a page', () => new Response('<!doctype html>'), 'the answer is not JSON'],
  ['another shape', () => Response.json({ name: 1 }), 'unexpected JSON'],
];

for (const [what, answer, reason] of failures) {
  it(`reports ${what} from either source, and reads it again next time`, () => {
    const answers = new Map([NPM, VERSION].map((url) => [url, answer]));

    return Effect.gen(function* () {
      const ledger = yield* Ledger;
      const version = ledger.version('ui-router-effect', '0.7.1');

      assert.equal(
        (yield* Effect.flip(ledger.packages)).message,
        `registry.npmjs.org: ${reason}`,
      );
      assert.equal(
        (yield* Effect.flip(version)).message,
        `lit-ui-router.dev: ${reason}`,
      );

      answers.clear();
      assert.equal((yield* ledger.packages).length, fixtureNames.length);
      assert.equal((yield* version)?.status, 'released');
    }).pipe(Effect.provide(withHttp(fakeHttp(answers))), Effect.runPromise);
  });
}

it('gives up on a source that never answers', () =>
  Effect.gen(function* () {
    const { version } = yield* Ledger;

    const reading = yield* Effect.forkChild(
      Effect.flip(version('ui-router-effect', '0.7.1')),
    );

    yield* TestClock.adjust('10 seconds');
    assert.equal(
      (yield* Fiber.join(reading)).message,
      'lit-ui-router.dev: no answer in 10s',
    );
  }).pipe(
    Effect.provide(withHttp(fakeHttp(new Map([[VERSION, 'silent']])))),
    Effect.provide(TestClock.layer()),
    Effect.runPromise,
  ));

it('has no record of a version without a ledger row', () =>
  Effect.gen(function* () {
    assert.equal(
      yield* (yield* Ledger).version('ui-router-effect', '0.0.0-stage'),
      null,
    );
  }).pipe(Effect.provide(withHttp(fakeHttp())), Effect.runPromise));
