import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';

import type { ServerRouter, Verdict } from '../src/index.ts';
import { createConnectMiddleware } from '../src/connect.ts';
import type { ConnectRequest, ConnectResponse } from '../src/connect.ts';
import { createServerRouter } from './server-router.ts';

// A router that answers every request with one fixed verdict — isolates the
// adapter's verdict → response mechanics from the resolver under test.
const routerOf = (verdict: Verdict): ServerRouter => ({
  resolve: () => Promise.resolve(verdict),
});

interface Harness {
  req: ConnectRequest;
  res: ConnectResponse;
  next: (...args: unknown[]) => void;
  // Resolves the moment the request is answered (res.end) or passed (next).
  done: Promise<void>;
  writeHead: Array<{ status: number; rest: unknown[] }>;
  headers: Record<string, string>;
  ended: boolean;
  body?: string;
  nextArgs: unknown[][];
}

// Builds a req/res/next triple that records everything the middleware touches.
// Headers default to a GET navigation so the middleware engages.
const harness = (overrides: Partial<ConnectRequest> = {}): Harness => {
  let settle!: () => void;

  const h: Harness = {
    req: {
      url: '/app/about',
      method: 'GET',
      headers: { accept: 'text/html' },
      ...overrides,
    },
    res: {
      writeHead(status: number, ...rest: unknown[]) {
        h.writeHead.push({ status, rest });

        return h.res;
      },
      setHeader(name: string, value: string) {
        h.headers[name] = value;

        return h.res;
      },
      end(body?: string) {
        h.ended = true;
        h.body = body;
        settle();

        return h.res;
      },
    },
    next: (...args: unknown[]) => {
      h.nextArgs.push(args);
      settle();
    },
    done: new Promise<void>((resolve) => {
      settle = resolve;
    }),
    writeHead: [],
    headers: {},
    ended: false,
    nextArgs: [],
  };

  return h;
};

const CANONICAL_ABOUT = '</app/about>; rel="canonical"';

describe('createConnectMiddleware', () => {
  it('answers redirects 302 with the request search merged into the Location', async () => {
    const mw = createConnectMiddleware(
      routerOf({
        kind: 'redirect',
        mount: '/app',
        location: '/app/home',
        status: 302,
      }),
    );

    const h = harness({ url: '/app/old?ref=email' });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.deepEqual(h.writeHead, [
      { status: 302, rest: [{ Location: '/app/home?ref=email' }] },
    ]);
    assert.equal(h.ended, true);
    assert.equal(h.nextArgs.length, 0);
  });

  it('keeps a request fragment out of the merged search', async () => {
    const mw = createConnectMiddleware(
      routerOf({
        kind: 'redirect',
        mount: '/app',
        location: '/app/home',
        status: 302,
      }),
    );

    const h = harness({ url: '/app/old?a=1#frag' });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.deepEqual(h.writeHead[0].rest, [{ Location: '/app/home?a=1' }]);
  });

  it('does not double-append search when the redirect target carries its own query', async () => {
    const mw = createConnectMiddleware(
      routerOf({
        kind: 'redirect',
        mount: '/app',
        location: '/app/home?tab=1',
        status: 302,
      }),
    );

    const h = harness({ url: '/app/old?tab=2' });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.deepEqual(h.writeHead[0].rest, [{ Location: '/app/home?tab=1' }]);
  });

  it('serves a plain shell with a canonical Link and rewrites req.url into the static layer', async () => {
    const mw = createConnectMiddleware(
      routerOf({ kind: 'shell', mount: '/app' }),
    );

    const h = harness({ url: '/app/about' });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.equal(h.headers.Link, CANONICAL_ABOUT);
    assert.equal(h.req.url, '/app'); // default shellPath = mount base
    assert.equal(h.nextArgs.length, 1);
    assert.equal(h.ended, false); // the static layer ends it
  });

  for (const mode of ['setHeader', 'writeHead'] as const) {
    it(`keeps the canonical Link when the downstream layer sends its own through ${mode}`, async () => {
      const preload = '</app.js>; rel=preload; as=script';

      const mw = createConnectMiddleware(
        routerOf({ kind: 'shell', mount: '/app' }),
      );

      const server = http.createServer((req, res) =>
        mw(req, res, () => {
          if (mode === 'setHeader') res.setHeader('Link', preload);
          else res.writeHead(200, { Link: preload });

          res.end('<html>shell</html>');
        }),
      );

      await new Promise<void>((resolve) =>
        server.listen(0, '127.0.0.1', resolve),
      );

      try {
        // SAFETY: a listening TCP server's address is an AddressInfo.
        const { port } = server.address() as AddressInfo;

        const res = await fetch(`http://127.0.0.1:${port}/app/about`, {
          headers: { accept: 'text/html' },
        });

        assert.equal(res.headers.get('Link'), `${CANONICAL_ABOUT}, ${preload}`);
      } finally {
        server.close();
      }
    });
  }

  it('sends the canonical Link once when the downstream layer re-sets it alongside its own', async () => {
    const mw = createConnectMiddleware(
      routerOf({ kind: 'shell', mount: '/app' }),
    );

    const h = harness();
    mw(h.req, h.res, h.next);
    await h.done;

    const both = `${h.headers.Link}, </app.js>; rel=preload`;
    h.res.setHeader('Link', both);
    h.res.setHeader('X-Other', 'kept');

    assert.equal(h.headers.Link, both);
    assert.equal(h.headers['X-Other'], 'kept');
  });

  it('percent-encodes what a raw request target cannot carry inside the Link', async () => {
    const mw = createConnectMiddleware(
      routerOf({ kind: 'shell', mount: '/app' }),
    );

    const h = harness({ url: '/app/a<b>"c d?q=<x>' });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.equal(h.headers.Link, '</app/a%3Cb%3E%22c%20d>; rel="canonical"');
  });

  it('names the root canonical for a request target that carries no path', async () => {
    const mw = createConnectMiddleware(
      createServerRouter({
        mounts: {
          '/': {
            routes: [
              { name: 'home', url: '' },
              { name: 'about', url: '/about' },
            ],
          },
        },
      }),
    );

    // An absolute-form target (a proxy's request line) may end at the authority.
    for (const url of [
      'http://example.test',
      'http://example.test?ref=email',
      '?ref=email',
      '',
    ]) {
      const h = harness({ url });
      mw(h.req, h.res, h.next);
      await h.done;
      assert.equal(h.headers.Link, '</>; rel="canonical"', url);
      assert.deepEqual(h.nextArgs, [[]], url);
    }

    const h = harness({ url: 'http://example.test/about?ref=email#team' });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.equal(h.headers.Link, '</about>; rel="canonical"');
  });

  it('names a path on this origin, never another host or scheme', async () => {
    const mw = createConnectMiddleware(
      routerOf({ kind: 'shell', mount: '/app' }),
    );

    for (const [url, link] of [
      ['/app/%7Euser/a%2Fb', '</app/%7Euser/a%2Fb>; rel="canonical"'],
      ['http://example.test//app/about', '</app/about>; rel="canonical"'],
      ['///example.test/app', '</example.test/app>; rel="canonical"'],
      ['mailto:app', '</mailto:app>; rel="canonical"'],
    ] as const) {
      const h = harness({ url });
      mw(h.req, h.res, h.next);
      await h.done;
      assert.equal(h.headers.Link, link, url);
    }
  });

  it('strips validators and relabels the downstream status for a status’d shell', async () => {
    const mw = createConnectMiddleware(
      routerOf({ kind: 'shell', mount: '/app', status: 404 }),
    );

    const h = harness({
      url: '/app/missing',
      headers: {
        accept: 'text/html',
        'if-none-match': '"abc"',
        'if-modified-since': 'yesterday',
      },
    });

    mw(h.req, h.res, h.next);
    await h.done;
    // No canonical Link for an error representation.
    assert.equal(h.headers.Link, undefined);
    // Conditional validators gone so the assets fetch answers a full body.
    assert.equal(h.req.headers['if-none-match'], undefined);
    assert.equal(h.req.headers['if-modified-since'], undefined);
    assert.equal(h.nextArgs.length, 1);
    // The downstream 200 is relabeled to the verdict's 404; a 304 passes.
    h.res.writeHead(200, { 'Content-Type': 'text/html' });
    h.res.writeHead(304);
    assert.deepEqual(
      h.writeHead.map((call) => call.status),
      [404, 304],
    );
  });

  it('serves the shell at 400 for a url its route cannot decode', async () => {
    const mw = createConnectMiddleware(
      createServerRouter({
        mounts: { '/app': { routes: [{ name: 'contact', url: '/c/:id' }] } },
      }),
    );

    const h = harness({
      url: '/app/c/100%',
      headers: { accept: 'text/html', 'if-none-match': '"abc"' },
    });

    mw(h.req, h.res, h.next);
    await h.done;
    assert.equal(h.headers.Link, undefined);
    assert.equal(h.req.headers['if-none-match'], undefined);
    assert.equal(h.req.url, '/app');
    h.res.writeHead(200);
    assert.deepEqual(
      h.writeHead.map((call) => call.status),
      [400],
    );
  });

  it('answers a mount-owned miss with an honest 404', async () => {
    const mw = createConnectMiddleware(
      routerOf({ kind: 'notFound', mount: '/app' }),
    );

    const h = harness({ url: '/app/nope' });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.equal(h.writeHead[0].status, 404);
    assert.match(h.body ?? '', /404 Not Found — \/app/);
    assert.equal(h.nextArgs.length, 0);
  });

  it('sends no 404 body for a HEAD miss', async () => {
    const mw = createConnectMiddleware(
      routerOf({ kind: 'notFound', mount: '/app' }),
    );

    const h = harness({ url: '/app/nope', method: 'HEAD' });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.equal(h.writeHead[0].status, 404);
    assert.equal(h.body, undefined);
  });

  it('passes a mountless miss straight through', async () => {
    const mw = createConnectMiddleware(routerOf({ kind: 'notFound' }));
    const h = harness({ url: '/elsewhere' });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.equal(h.nextArgs.length, 1);
    assert.equal(h.writeHead.length, 0);
    assert.equal(h.ended, false);
  });

  const claims: Verdict = {
    kind: 'delegate',
    mount: '/app',
    subpath: '/claims',
    delegate: 'ledger',
    state: 'claims',
    params: {},
  };

  it('throws at construction for a router that names delegate keys, unless delegates is next', () => {
    const router = createServerRouter({
      mounts: {
        '/app': {
          routes: [{ name: 'claims', url: '/claims', delegate: 'ledger' }],
        },
      },
    });

    assert.throws(
      () => createConnectMiddleware(router),
      /names delegate keys \(ledger\); Connect cannot call them, so pass delegates: 'next'/,
    );
    assert.doesNotThrow(() =>
      createConnectMiddleware(router, { delegates: 'next' }),
    );
  });

  it('fails a structural delegate verdict through next(error) without the opt-in', async () => {
    const mw = createConnectMiddleware(routerOf(claims));
    const h = harness({ url: '/app/claims' });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.equal(h.nextArgs.length, 1);
    assert.match(
      String(h.nextArgs[0][0]),
      /a delegate verdict for 'ledger' needs delegates: 'next'/,
    );
    assert.equal(h.ended, false);
  });

  it('passes a delegate verdict through to the downstream stack with delegates next', async () => {
    const mw = createConnectMiddleware(routerOf(claims), { delegates: 'next' });

    const h = harness({ url: '/app/claims' });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.deepEqual(h.nextArgs, [[]]);
    assert.equal(h.req.url, '/app/claims');
    assert.equal(h.headers.Link, undefined);
    assert.equal(h.ended, false);
  });

  const badge: Verdict = {
    kind: 'response',
    mount: '/app',
    subpath: '/badge.svg',
    state: 'badge',
    params: {},
  };

  it('throws at construction for a router that declares response states, unless responses is next', () => {
    const router = createServerRouter({
      mounts: {
        '/app': {
          routes: [{ name: 'badge', url: '/badge.svg', response: true }],
        },
      },
    });

    assert.throws(
      () => createConnectMiddleware(router),
      /declares response states \(badge\); Connect cannot answer them, so pass responses: 'next'/,
    );
    assert.doesNotThrow(() =>
      createConnectMiddleware(router, { responses: 'next' }),
    );
  });

  it('fails a structural response verdict through next(error) without the opt-in', async () => {
    const mw = createConnectMiddleware(routerOf(badge));
    const h = harness({ url: '/app/badge.svg' });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.match(
      String(h.nextArgs[0][0]),
      /a response verdict for 'badge' needs responses: 'next'/,
    );
    assert.equal(h.ended, false);
  });

  it('passes a response verdict through to the downstream stack with responses next', async () => {
    const mw = createConnectMiddleware(routerOf(badge), { responses: 'next' });

    const h = harness({ url: '/app/badge.svg' });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.deepEqual(h.nextArgs, [[]]);
    assert.equal(h.req.url, '/app/badge.svg');
    assert.equal(h.headers.Link, undefined);
  });

  it('fails a throw from serveShell through next(error)', async () => {
    const thrown = new Error('shell asset unreadable');

    const mw = createConnectMiddleware(
      routerOf({ kind: 'shell', mount: '/app' }),
      {
        serveShell: () => {
          throw thrown;
        },
      },
    );

    const h = harness();
    mw(h.req, h.res, h.next);
    await h.done;

    assert.deepEqual(h.nextArgs, [[thrown]]);
  });

  it('fails a throw from serveNotFound through next(error)', async () => {
    const thrown = new Error('404 page unreadable');

    const mw = createConnectMiddleware(
      routerOf({ kind: 'notFound', mount: '/app' }),
      {
        serveNotFound: () => {
          throw thrown;
        },
      },
    );

    const h = harness();
    mw(h.req, h.res, h.next);
    await h.done;

    assert.deepEqual(h.nextArgs, [[thrown]]);
  });

  it('fails a throw from the response writers through next(error)', async () => {
    const thrown = new Error('headers already sent');

    const mw = createConnectMiddleware(
      routerOf({ kind: 'shell', mount: '/app' }),
    );

    const h = harness();

    h.res.setHeader = () => {
      throw thrown;
    };

    mw(h.req, h.res, h.next);
    await h.done;

    assert.deepEqual(h.nextArgs, [[thrown]]);
  });

  it('calls next once when serveShell passes the request on and then throws', async () => {
    const thrown = new Error('after next');
    const rejections: unknown[] = [];

    // node:test fails a test on any unhandled rejection; take its listeners
    // off for the one this case expects.
    const runnerListeners = process.listeners('unhandledRejection');
    process.removeAllListeners('unhandledRejection');
    process.on('unhandledRejection', (reason) => rejections.push(reason));

    const mw = createConnectMiddleware(
      routerOf({ kind: 'shell', mount: '/app' }),
      {
        serveShell: (_mount, _req, _res, next) => {
          next();

          throw thrown;
        },
      },
    );

    const h = harness();

    try {
      mw(h.req, h.res, h.next);
      await h.done;
      await new Promise((resolve) => setImmediate(resolve));
    } finally {
      process.removeAllListeners('unhandledRejection');

      for (const listener of runnerListeners)
        process.on('unhandledRejection', listener);
    }

    assert.deepEqual(h.nextArgs, [[]]);
    assert.deepEqual(rejections, [thrown]);
  });

  it('never judges non-navigation requests (module and asset fetches pass)', async () => {
    const mw = createConnectMiddleware(
      routerOf({ kind: 'shell', mount: '/app' }),
    );

    // A Vite module fetch on a route-shaped path: Accept: */*.
    const h = harness({ url: '/app/about', headers: { accept: '*/*' } });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.equal(h.nextArgs.length, 1);
    assert.equal(h.req.url, '/app/about'); // untouched, not rewritten
    assert.equal(h.headers.Link, undefined);
  });

  it('passes a hand-built request whose accept header is null', async () => {
    const mw = createConnectMiddleware(
      routerOf({ kind: 'shell', mount: '/app' }),
    );

    const h = harness({
      url: '/app/about',
      // oxlint-disable-next-line anti-slop/no-chained-type-assertions, anti-slop/require-safety-comment-for-type-assertion -- deliberately ill-typed header exercises the runtime check
      headers: { accept: null as unknown as undefined },
    });

    mw(h.req, h.res, h.next);
    await h.done;
    assert.equal(h.nextArgs.length, 1);
    assert.equal(h.req.url, '/app/about');
  });

  it('honours shellPath and shouldHandle overrides', async () => {
    const mw = createConnectMiddleware(
      routerOf({ kind: 'shell', mount: '/app' }),
      {
        shellPath: (mount) => `${mount}/index.html`,
        shouldHandle: () => true,
      },
    );

    // A non-navigation POST the default heuristic would skip.
    const h = harness({ url: '/app/deep', method: 'POST', headers: {} });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.equal(h.req.url, '/app/index.html');
    assert.equal(h.nextArgs.length, 1);
  });

  it('routes real createServerRouter verdicts end to end', async () => {
    const router = createServerRouter({
      mounts: {
        '/app': {
          routes: [
            { name: 'home', url: '' },
            { name: 'about', url: '/about' },
            { name: 'missing' },
          ],
          redirects: [{ pattern: '/legacy', to: { state: 'about' } }],
          otherwise: { state: 'missing' },
        },
      },
    });

    const mw = createConnectMiddleware(router);

    // A matched route → shell, rewritten to the mount base.
    {
      const h = harness({ url: '/app/about' });
      mw(h.req, h.res, h.next);
      await h.done;
      assert.equal(h.req.url, '/app');
      assert.equal(h.headers.Link, CANONICAL_ABOUT);
    }

    // A redirect rule → 302.
    {
      const h = harness({ url: '/app/legacy' });
      mw(h.req, h.res, h.next);
      await h.done;
      assert.equal(h.writeHead[0].status, 302);
    }

    // An unknown path under a mount with `otherwise` → status’d 404 shell.
    {
      const h = harness({ url: '/app/ghost' });
      mw(h.req, h.res, h.next);
      await h.done;
      assert.equal(h.req.url, '/app'); // shell rewrite
      h.res.writeHead(200);
      assert.equal(h.writeHead.at(-1)?.status, 404); // relabeled
    }
  });
});

describe('createConnectMiddleware under a base', () => {
  const router = createServerRouter({
    mounts: {
      '/': {
        routes: [
          { name: 'home', url: '/' },
          { name: 'about', url: '/about' },
          { name: 'legacy', url: '/legacy', redirectTo: 'about' },
        ],
      },
    },
  });

  const mw = createConnectMiddleware(router, { base: '/solar/' });

  it('matches the url with the base taken off and serves the shell at the base', async () => {
    const h = harness({ url: '/solar/about?x=1' });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.equal(h.req.url, '/solar/');
    assert.deepEqual(h.nextArgs, [[]]);
    assert.equal(h.headers.Link, '</solar/about>; rel="canonical"');
  });

  it('serves the base itself, with or without its trailing slash', async () => {
    for (const url of ['/solar/', '/solar']) {
      const h = harness({ url });
      mw(h.req, h.res, h.next);
      await h.done;
      assert.equal(h.req.url, '/solar/');
      assert.equal(h.headers.Link, '</solar/>; rel="canonical"');
    }
  });

  it('puts the base back on a redirect Location', async () => {
    const h = harness({ url: '/solar/legacy?ref=x' });
    mw(h.req, h.res, h.next);
    await h.done;
    assert.deepEqual(h.writeHead, [
      { status: 302, rest: [{ Location: '/solar/about?ref=x' }] },
    ]);
  });

  it('passes a request outside the base through untouched', async () => {
    for (const url of ['/legacy', '/solarium/about']) {
      const h = harness({ url });
      mw(h.req, h.res, h.next);
      await h.done;
      assert.equal(h.req.url, url);
      assert.deepEqual(h.nextArgs, [[]]);
      assert.deepEqual(h.writeHead, []);
    }
  });

  it('leaves an absolute redirect target as written', async () => {
    const away = createConnectMiddleware(
      routerOf({
        kind: 'redirect',
        mount: '/',
        location: 'https://example.com/x',
        status: 301,
      }),
      { base: '/solar' },
    );

    const h = harness({ url: '/solar/x' });
    away(h.req, h.res, h.next);
    await h.done;
    assert.deepEqual(h.writeHead, [
      { status: 301, rest: [{ Location: 'https://example.com/x' }] },
    ]);
  });

  it('rejects a relative or full-URL base', () => {
    for (const base of ['./', '', 'solar/'])
      assert.throws(
        () => createConnectMiddleware(router, { base }),
        /is relative/,
      );

    for (const base of ['https://cdn.example.com/solar/', '//cdn/solar/'])
      assert.throws(
        () => createConnectMiddleware(router, { base }),
        /is a full URL/,
      );
  });
});
