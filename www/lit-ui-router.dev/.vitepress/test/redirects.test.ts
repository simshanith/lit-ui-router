import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';

import { REDIRECTS } from '../../catalog/redirects.ts';
import { SURFACES } from '../../catalog/surfaces.ts';
import {
  builtProblems,
  MAIN_ALIAS,
  matchRedirect,
  movedProblems,
  movedUrls,
  redirectLines,
  redirectsFileBody,
  RESERVED_PREFIX,
  reservedProblems,
  spellings,
  tableProblems,
  workerFirstProblems,
} from '../redirects.ts';

describe('catalog/redirects.ts', () => {
  const lines = redirectLines(REDIRECTS);

  it('stays within the limits, ordering, anchoring and chain rules', () => {
    assert.deepEqual(tableProblems(lines), []);
  });

  // published-links.test.ts holds the linkedFrom marks to catalog/published-urls.txt.
  it('sends every URL the API reference served to its page under /reference/<npm-name>/, in one hop', () => {
    const renamed = (url: string) =>
      url
        .replace(/^\/api\.md$/, '/reference.md')
        .replace(/^\/api\/reference(?=[/.])/, '/reference/lit-ui-router')
        .replace(
          /^\/api\/navigation-location-plugin(?=[/.])/,
          '/reference/ui-router-navigation-location-plugin',
        )
        .replace(/^\/api\//, '/reference/')
        .replace(
          /^(\/reference\/ui-router-server)\/matcher(?=[/.])/,
          '$1/url-matcher',
        )
        .replace(
          /^(\/reference\/ui-router-server)\/simulate(?=[/.])/,
          '$1/headless',
        )
        .replace(
          /^(\/reference\/ui-router-server)\/ssr-client(?=[/.])/,
          '$1/ssr/client',
        )
        .replace(
          /^(\/reference\/ui-router-registry\/index)\/type-aliases(?=\/TypedRouteSnapshot(\.md)?$)/,
          '$1/interfaces',
        );

    const urls = movedUrls();

    assert.ok(urls.length > 0);

    for (const url of urls) {
      const redirect = matchRedirect(lines, url);

      assert.ok(redirect, url);
      assert.deepEqual(redirect, { location: renamed(url), status: 301 }, url);
      assert.equal(matchRedirect(lines, redirect.location), null, url);
    }
  });

  it('sends a renamed reference module or page to its new name, in one hop', () => {
    for (const [from, to] of [
      [
        '/reference/ui-router-server/matcher/functions/exec',
        '/reference/ui-router-server/url-matcher/functions/exec',
      ],
      [
        '/reference/ui-router-server/matcher/',
        '/reference/ui-router-server/url-matcher/',
      ],
      [
        '/reference/ui-router-server/simulate.md',
        '/reference/ui-router-server/headless.md',
      ],
      [
        '/reference/ui-router-server/router/matcher.md',
        '/reference/ui-router-server/index.md',
      ],
      [
        '/reference/ui-router-server/router/matcher/functions/createServerRouter',
        '/reference/ui-router-server/index/functions/createServerRouter',
      ],
      [
        '/reference/ui-router-registry/index/type-aliases/TypedRouteSnapshot',
        '/reference/ui-router-registry/index/interfaces/TypedRouteSnapshot',
      ],
      [
        '/reference/ui-router-runtime/location/navigation/interfaces/BrowserWindow',
        '/reference/ui-router-runtime/location/hash-history/interfaces/BrowserWindow',
      ],
      [
        '/reference/ui-router-runtime/location/navigation/type-aliases/NavigationLocationFallback',
        '/reference/ui-router-runtime/location/hash-navigation/type-aliases/NavigationLocationFallback',
      ],
    ]) {
      assert.deepEqual(
        matchRedirect(lines, from),
        { location: to, status: 301 },
        from,
      );
      assert.equal(matchRedirect(lines, to), null, to);
    }
  });

  it('leaves no moved URL outside the reserved prefix and the old reference', () => {
    assert.deepEqual(
      movedUrls().filter(
        (url) => !url.startsWith(RESERVED_PREFIX) && url !== '/api.md',
      ),
      [],
    );
  });

  // surfaces.test.ts holds the worker rows to wrangler.jsonc's run_worker_first.
  it('sends no source to the worker, where _redirects never applies', () => {
    const patterns = SURFACES.flatMap(({ renderer, paths }) =>
      renderer === 'worker' ? paths : [],
    );

    assert.ok(patterns.length > 0);
    assert.deepEqual(workerFirstProblems(lines, patterns), []);
  });
});

describe('tableProblems', () => {
  it('flags a static rule after a dynamic one, a duplicate, an unanchored path, the snapshot prefix and a chain', () => {
    assert.deepEqual(
      tableProblems([
        { from: '/old/*', to: '/new/:splat', status: 301 },
        { from: '/a', to: '/b', status: 301 },
        { from: '/a', to: '/c', status: 301 },
        { from: 'x', to: 'https://example.com/', status: 301 },
        { from: '/v1/guide', to: '/guide', status: 301 },
        { from: '/b', to: '/d', status: 301 },
      ]),
      [
        'duplicate sources',
        '/a /b 301: static rule after a dynamic one',
        '/a /b 301: target is redirected again',
        '/a /c 301: static rule after a dynamic one',
        'x https://example.com/ 301: static rule after a dynamic one',
        'x https://example.com/ 301: not root-anchored',
        '/v1/guide /guide 301: static rule after a dynamic one',
        '/v1/guide /guide 301: source under /v1/',
        '/b /d 301: static rule after a dynamic one',
      ],
    );
  });

  it('flags a line over 1,000 characters and counts over the limits', () => {
    const long = `/${'a'.repeat(1000)}`;

    const many = Array.from({ length: 101 }, (_, i) => ({
      from: `/d${i}/*`,
      to: '/',
      status: 301,
    }));

    assert.deepEqual(tableProblems([{ from: long, to: '/', status: 301 }]), [
      `${long} / 301: over 1000 characters`,
    ]);
    assert.deepEqual(tableProblems(many), ['over 100 dynamic rules']);
  });
});

describe('workerFirstProblems', () => {
  it('flags sources under a pattern, honouring negations', () => {
    assert.deepEqual(
      workerFirstProblems(
        [
          { from: '/app/old', to: '/', status: 301 },
          { from: '/app/public/:page', to: '/', status: 301 },
          { from: '/docs', to: '/', status: 301 },
        ],
        ['/app/*', '!/app/public/*'],
      ),
      ['/app/old / 301: run_worker_first'],
    );
    assert.deepEqual(
      workerFirstProblems([{ from: '/docs', to: '/', status: 301 }], ['/*']),
      ['/docs / 301: run_worker_first'],
    );
  });
});

describe('matchRedirect', () => {
  const rules = [
    { from: '/exact', to: '/target/', status: 301 },
    { from: '/guide/:page/notes', to: '/notes/:page', status: 301 },
    { from: '/old/*', to: '/new/:splat', status: 302 },
  ];

  it('matches static, placeholder and splat sources, first match first', () => {
    assert.deepEqual(matchRedirect(rules, '/exact'), {
      location: '/target/',
      status: 301,
    });
    assert.deepEqual(matchRedirect(rules, '/guide/a/notes'), {
      location: '/notes/a',
      status: 301,
    });
    assert.deepEqual(matchRedirect(rules, '/old/a/b'), {
      location: '/new/a/b',
      status: 302,
    });
    assert.equal(matchRedirect(rules, '/exact/'), null);
    assert.equal(matchRedirect(rules, '/exactly'), null);
  });
});

describe('spellings', () => {
  it('adds the trailing-slash and .html spellings of a page, and the bare and index.html ones of a folder', () => {
    assert.deepEqual(
      spellings({ from: '/page', to: '/new/', status: 301 }).map(
        ({ from }) => from,
      ),
      ['/page', '/page/', '/page.html'],
    );
    assert.deepEqual(
      spellings({ from: '/folder/', to: '/new/', status: 301 }).map(
        ({ from }) => from,
      ),
      ['/folder/', '/folder', '/folder/index.html'],
    );
  });

  it('leaves files and dynamic sources alone', () => {
    for (const from of ['/page.md', '/old/*', '/guide/:page'])
      assert.deepEqual(spellings({ from, to: '/', status: 301 }), [
        { from, to: '/', status: 301 },
      ]);
  });
});

describe('redirectsFileBody', () => {
  it('writes one `from to status` line per rule', () => {
    assert.equal(
      redirectsFileBody([{ from: '/a', to: '/b/', status: 301 }]),
      '/a /b/ 301\n',
    );
  });
});

describe('builtProblems', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'redirects-'));

  for (const file of ['moved/index.html', 'page.html', 'copy.md', 'old.html']) {
    mkdirSync(dirname(join(outDir, file)), { recursive: true });
    writeFileSync(join(outDir, file), '');
  }

  it('passes targets that resolve to a file and sources that do not', () => {
    assert.deepEqual(
      builtProblems(
        [
          { from: '/gone', to: '/moved/', status: 301 },
          { from: '/gone-too', to: '/page', status: 301 },
          { from: '/gone.md', to: '/copy.md', status: 301 },
          { from: '/gone/*', to: '/nowhere/:splat', status: 301 },
        ],
        outDir,
      ),
      [],
    );
  });

  it('flags a dead target and a source a built file still answers', () => {
    assert.deepEqual(
      builtProblems(
        [
          { from: '/gone', to: '/missing', status: 301 },
          { from: '/old', to: '/page', status: 301 },
        ],
        outDir,
      ),
      [
        '/gone /missing 301: no built file at the target',
        '/old /page 301: a built file still answers the source',
      ],
    );
  });
});

describe('movedProblems', () => {
  const outDir = mkdtempSync(join(tmpdir(), 'moved-'));

  for (const file of ['new/page.html', 'new/index.html', 'old/stale.html']) {
    mkdirSync(dirname(join(outDir, file)), { recursive: true });
    writeFileSync(join(outDir, file), '');
  }

  const rules = [
    { from: '/old/*', to: '/new/:splat', status: 301 },
    { from: '/older/*', to: '/new/:splat', status: 301 },
  ];

  it('passes a moved URL whose rule lands on a built file', () => {
    assert.deepEqual(
      movedProblems(rules, ['/old/page', '/old/', '/older/page'], outDir),
      [],
    );
  });

  it('flags a URL no rule catches, a dead target and a source still built', () => {
    assert.deepEqual(
      movedProblems(rules, ['/gone', '/old/missing', '/old/stale'], outDir),
      [
        '/gone: no rule',
        '/old/missing -> /new/missing: no built file at the target',
        '/old/stale -> /new/stale: no built file at the target',
        '/old/stale: a built file still answers it',
      ],
    );
  });
});

describe('reservedProblems', () => {
  it('flags a built file under the reserved prefix', () => {
    const outDir = mkdtempSync(join(tmpdir(), 'reserved-'));

    writeFileSync(join(outDir, 'index.html'), '');
    assert.deepEqual(reservedProblems(outDir), []);

    mkdirSync(join(outDir, RESERVED_PREFIX));
    writeFileSync(join(outDir, RESERVED_PREFIX, 'index.html'), '');
    assert.deepEqual(reservedProblems(outDir), [
      '/api/: built files sit under the reserved prefix',
    ]);
  });

  it("flags a built page the alias's redirect would hide", () => {
    for (const file of ['main.html', 'main/index.html']) {
      const outDir = mkdtempSync(join(tmpdir(), 'alias-'));

      mkdirSync(dirname(join(outDir, file)), { recursive: true });
      writeFileSync(join(outDir, file), '');
      assert.deepEqual(reservedProblems(outDir), [
        `${MAIN_ALIAS}: built files sit under the alias the worker redirects`,
      ]);
    }
  });
});

describe('tableProblems on dynamic rules', () => {
  it('flags dynamic sources that overlap, whatever their order', () => {
    assert.deepEqual(
      tableProblems([
        { from: '/old/a/*', to: '/new/a/:splat', status: 301 },
        { from: '/old/*', to: '/new/:splat', status: 301 },
        { from: '/other/:page', to: '/new/:page', status: 301 },
      ]),
      [
        '/old/a/* /new/a/:splat 301: overlaps another dynamic rule',
        '/old/* /new/:splat 301: overlaps another dynamic rule',
        '/other/:page /new/:page 301: dynamic source is not a literal prefix ending in /*',
      ],
    );
  });
});
