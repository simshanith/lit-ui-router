import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { it } from 'node:test';

import { Effect, Fiber, Layer } from 'effect';
import { FetchHttpClient } from 'effect/http';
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
  [
    'an outage that says when to come back',
    () => new Response('', { status: 503, headers: { 'retry-after': '60' } }),
    'HTTP 503',
  ],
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

it('refuses a redirect to another host, from either source', () => {
  const http = fakeHttp(
    new Map(
      [NPM, VERSION].map((url) => [
        url,
        () => Response.redirect('https://elsewhere.example/x', 302),
      ]),
    ),
  );

  return Effect.gen(function* () {
    const ledger = yield* Ledger;

    assert.equal(
      (yield* Effect.flip(ledger.packages)).message,
      'registry.npmjs.org: redirects to elsewhere.example, not followed',
    );
    assert.equal(
      (yield* Effect.flip(ledger.version('ui-router-effect', '0.7.1'))).message,
      'lit-ui-router.dev: redirects to elsewhere.example, not followed',
    );
    assert.deepEqual(
      new Set(http.requests.map(({ url }) => new URL(url).host)),
      new Set(['registry.npmjs.org', 'lit-ui-router.dev']),
    );
  }).pipe(Effect.provide(withHttp(http)), Effect.runPromise);
});

it('has the real fetch stop at a redirect', async () => {
  const paths: (string | undefined)[] = [];

  // Loopback stands in for the docs site; a followed redirect would come back to it.
  const server = createServer((request, response) => {
    paths.push(request.url);
    response.writeHead(302, { location: '/followed' }).end();
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });

  // SAFETY: a server listening on a TCP port has an AddressInfo.
  const { port } = server.address() as AddressInfo;

  const loopback: typeof fetch = (input, init) =>
    fetch(
      new URL(
        new URL(input instanceof Request ? input.url : input).pathname,
        `http://127.0.0.1:${port}`,
      ),
      init,
    );

  try {
    await Effect.gen(function* () {
      const { version } = yield* Ledger;

      assert.match(
        (yield* Effect.flip(version('ui-router-effect', '0.7.1'))).message,
        /redirects to .*, not followed/,
      );
    }).pipe(
      Effect.provide(
        Ledger.layer([]).pipe(Layer.provide(FetchHttpClient.layer)),
      ),
      Effect.provideService(FetchHttpClient.Fetch, loopback),
      Effect.runPromise,
    );
  } finally {
    server.close();
  }

  assert.deepEqual(paths, ['/releases/ui-router-effect/0.7.1/']);
});

it('keeps a hostile name or version inside its own path segment', () => {
  const http = fakeHttp();

  return Effect.gen(function* () {
    const { version } = yield* Ledger;

    yield* version('ui-router-effect', '//elsewhere.example/../?x#y');
    yield* version('https://elsewhere.example', '%2e%2e');
    assert.deepEqual(
      http.requests.map(({ url }) => url),
      [
        'https://lit-ui-router.dev/releases/ui-router-effect/%2F%2Felsewhere.example%2F..%2F%3Fx%23y/',
        'https://lit-ui-router.dev/releases/https%3A%2F%2Felsewhere.example/%252e%252e/',
      ],
    );

    assert.equal(
      (yield* Effect.flip(version('..', '..'))).message,
      'lit-ui-router.dev: no such path as releases/../../',
    );
    assert.equal(http.requests.length, 2);
  }).pipe(Effect.provide(withHttp(http)), Effect.runPromise);
});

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
