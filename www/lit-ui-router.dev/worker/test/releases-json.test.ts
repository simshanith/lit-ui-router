import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { getByRole, getByText } from '@testing-library/dom';
import { parseHtml } from '@tools/lit-test-env/parse-html.ts';
import {
  ghState,
  npmState,
  statusOf,
  type VersionRow,
} from '@tools/release-ledger';
import { ROWS } from '@tools/release-ledger/fixtures';
import type { VersionDocument } from '@tools/release-ledger/version-document';

import '../dom-shim.ts';
import type { ReleaseDiffs } from '../releases/diff-data.ts';
import type { LedgerReader, LedgerVersion } from '../releases/ledger.ts';
import { GH_MOUNT, RELEASES_MOUNT } from '../releases/routes.ts';
import { serveReleases } from '../releases/serve.ts';
import { releaseStates } from '../releases/states.ts';
import {
  FIXTURE_ROWS,
  FIXTURE_RUN,
  fixtureLedger,
} from './ledger-stub/rows.ts';
import { memoryEdge } from './memory-cache.ts';
import { fixtureNotes } from './notes-stub.ts';

const ORIGIN = 'http://docs.test';

const unread = (pair: { name: string; from: string; to: string }) =>
  Promise.reject(new Error(`read ${pair.name}@${pair.from}...${pair.to}`));

const NO_DIFFS: ReleaseDiffs = { index: unread, files: unread, patch: unread };

const VERSION = '/releases/lit-ui-router/1.10.0/';

const HAL = 'application/hal+json';

const PROBLEM = 'application/problem+json';

const HTML = 'text/html; charset=utf-8';

interface Asked {
  accept?: string;
  method?: string;
  ledger?: LedgerReader;
}

const serve = async (
  path: string,
  { accept, method, ledger = fixtureLedger }: Asked = {},
): Promise<Response> => {
  const response = await serveReleases(
    new Request(`${ORIGIN}${path}`, {
      method,
      headers: accept === undefined ? {} : { Accept: accept },
    }),
    ledger,
    NO_DIFFS,
    fixtureNotes,
  );

  assert.ok(response);

  return response;
};

const json = (path: string, asked: Asked = {}) =>
  serve(path, { accept: 'application/json', ...asked });

// SAFETY: the tests assert the fields they read; the type only names them.
const documentOf = async (response: Response) =>
  (await response.json()) as VersionDocument;

const DOWN: LedgerReader = {
  packages: () => Promise.reject(new Error('ledger down')),
  distTags: () => Promise.reject(new Error('ledger down')),
  tagged: () => Promise.reject(new Error('ledger down')),
  versions: () => Promise.reject(new Error('ledger down')),
  recent: () => Promise.reject(new Error('ledger down')),
};

/** The fixture ledger with lit-ui-router@1.10.0 replaced by `base`, read as the ledger's view derives it. */
const ledgerWith = (base: VersionRow): LedgerReader => {
  const row: LedgerVersion = {
    ...base,
    name: 'lit-ui-router',
    version: '1.10.0',
    npm_state: npmState(base),
    gh_state: ghState(base),
    status: statusOf(base),
  };

  return {
    ...fixtureLedger,
    versions: async (name) =>
      (await fixtureLedger.versions(name)).map((candidate) =>
        candidate.version === row.version ? row : candidate,
      ),
  };
};

const released = FIXTURE_ROWS.find(({ version }) => version === '1.10.0');

assert.ok(released);

describe('the version page as JSON', () => {
  it('answers a released version with its whole document, cached like the page', async () => {
    const response = await json(VERSION);

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), HAL);
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=60');
    assert.equal(response.headers.get('Retry-After'), null);
    assert.equal(response.headers.get('Vary'), 'Accept');
    assert.deepEqual(await response.json(), {
      name: 'lit-ui-router',
      version: '1.10.0',
      status: 'released',
      finished: true,
      firstSeenAt: released.first_seen_at,
      tag: { name: 'lit-ui-router@1.10.0', sha: released.git_sha },
      npm: {
        state: 'active',
        integrity: released.npm_integrity,
        publishedAt: released.npm_published_at,
        deprecated: null,
        distTags: ['latest'],
      },
      github: {
        state: 'final',
        releaseId: released.gh_release_id,
        prerelease: false,
        publishedAt: released.gh_published_at,
      },
      conflicts: [],
      publishRun: { runId: FIXTURE_RUN.run.run_id, attempt: 1 },
      _links: {
        self: { href: VERSION },
        package: { href: '/releases/lit-ui-router/' },
        github: {
          href: 'https://github.com/simshanith/lit-ui-router/releases/tag/lit-ui-router%401.10.0',
        },
        npm: { href: 'https://www.npmjs.com/package/lit-ui-router/v/1.10.0' },
        tag: {
          href: 'https://github.com/simshanith/lit-ui-router/tree/lit-ui-router%401.10.0',
        },
        'publish-run': {
          href: `https://github.com/simshanith/lit-ui-router/actions/runs/${FIXTURE_RUN.run.run_id}/attempts/1`,
        },
      },
    });
  });

  for (const [status, row] of [
    ['tagged', ROWS.tagged],
    ['published', ROWS.published],
    ['untagged', { ...ROWS.released, git_sha: null }],
  ] as const)
    it(`answers a ${status} version uncached, with when to read it again`, async () => {
      const response = await json(VERSION, { ledger: ledgerWith(row) });

      assert.equal(response.status, 200);
      assert.equal(response.headers.get('Content-Type'), HAL);
      assert.equal(response.headers.get('Cache-Control'), 'no-store');
      assert.equal(response.headers.get('Retry-After'), '30');

      const document = await documentOf(response);

      assert.equal(document.status, status);
      assert.equal(document.finished, false);
    });

  it('answers a version in conflict at 200, cached like the page, naming the regions', async () => {
    const response = await json(VERSION, {
      ledger: ledgerWith({ ...ROWS.released, npm_conflict: 'null' }),
    });

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=60');
    assert.equal(response.headers.get('Retry-After'), null);

    const document = await documentOf(response);

    assert.equal(document.status, 'conflict');
    assert.equal(document.finished, false);
    assert.deepEqual(document.conflicts, ['npm']);
  });

  it('links only what a version has, and lists the dist-tags that point at it', async () => {
    const prerelease = await documentOf(
      await json('/releases/lit-ui-router/1.11.0-rc.0/'),
    );

    assert.deepEqual(prerelease.npm?.distTags, ['next']);
    assert.equal(prerelease.github, null);
    assert.equal(prerelease.publishRun, null);
    assert.deepEqual(Object.keys(prerelease._links), [
      'self',
      'package',
      'npm',
      'tag',
    ]);

    const older = await documentOf(
      await json('/releases/lit-ui-router/1.2.0/'),
    );

    assert.deepEqual(older.npm?.distTags, []);
  });

  it('names no run the page would not link', async () => {
    const document = await documentOf(
      await json(VERSION, {
        ledger: {
          ...fixtureLedger,
          publishRun: () =>
            Promise.resolve({ ...FIXTURE_RUN.run, repository: 'someone/else' }),
        },
      }),
    );

    assert.equal(document.publishRun, null);
    assert.equal(document._links['publish-run'], undefined);
  });

  it('links what the page links, at the same addresses', async () => {
    const { _links: links } = await documentOf(await json(VERSION));
    const { body } = parseHtml(await (await serve(VERSION)).text());

    const hrefOf = (name: string) =>
      getByRole(body, 'link', { name }).getAttribute('href');

    const crumbs = getByRole(body, 'navigation', { name: 'Breadcrumb' });

    assert.equal(
      getByRole(crumbs, 'link', { name: 'lit-ui-router' }).getAttribute('href'),
      links.package.href,
    );
    assert.equal(
      hrefOf('GitHub release for lit-ui-router@1.10.0'),
      links.github?.href,
    );
    assert.equal(hrefOf('lit-ui-router@1.10.0'), links.tag?.href);
    assert.equal(
      hrefOf(`publish-npm.yml run ${FIXTURE_RUN.run.run_id}`),
      links['publish-run']?.href,
    );
  });

  it('keeps the search out of its self link', async () => {
    const document = await documentOf(
      await json(`${VERSION}?prereleases=show`),
    );

    assert.equal(document._links.self.href, VERSION);
  });

  it('answers HEAD with the document headers and no body', async () => {
    const response = await json(VERSION, { method: 'HEAD' });

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Content-Type'), HAL);
    assert.equal(response.headers.get('Vary'), 'Accept');
    assert.equal(response.body, null);
  });
});

describe('the release errors as JSON', () => {
  it('answers a version the ledger lacks with a 404 problem that says what a miss can mean', async () => {
    const response = await json('/releases/lit-ui-router/9.9.9/');

    assert.equal(response.status, 404);
    assert.equal(response.headers.get('Content-Type'), PROBLEM);
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=60');
    assert.equal(response.headers.get('Retry-After'), null);
    assert.equal(response.headers.get('Vary'), 'Accept');
    assert.deepEqual(await response.json(), {
      type: 'about:blank',
      title: 'Not in the release ledger',
      status: 404,
      detail:
        'The ledger has no row for lit-ui-router@9.9.9. A release whose publish is still being recorded has no row either.',
    });
  });

  it('answers an unreadable ledger with a 503 problem, uncached, with when to ask again', async () => {
    const response = await json(VERSION, { ledger: DOWN });

    assert.equal(response.status, 503);
    assert.equal(response.headers.get('Content-Type'), PROBLEM);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('Retry-After'), '60');
    assert.equal(response.headers.get('Vary'), 'Accept');
    assert.deepEqual(await response.json(), {
      type: 'about:blank',
      title: 'The release ledger is unavailable',
      status: 503,
    });
  });

  it('answers a path its route cannot decode with a 400 problem', async () => {
    const response = await json('/releases/lit-ui-router%/');

    assert.equal(response.status, 400);
    assert.equal(response.headers.get('Content-Type'), PROBLEM);
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=60');
    assert.deepEqual(await response.json(), {
      type: 'about:blank',
      title: 'Bad Request',
      status: 400,
    });
  });

  const MISSING = [404, 'Not in the release ledger'] as const;

  const UNMATCHED = [404, 'Not Found'] as const;

  const UNAVAILABLE = [503, 'The release ledger is unavailable'] as const;

  for (const [path, [status, title], ledger] of [
    // A package page, a response state and the /gh hand-off, each for a package the ledger lacks.
    ['/releases/not-a-package/', MISSING],
    ['/releases/not-a-package/latest', MISSING],
    ['/gh/releases/not-a-package/latest', MISSING],
    // Urls no state matches.
    ['/releases/a/b/c/d/', UNMATCHED],
    ['/gh/releases/', UNMATCHED],
    ['/releases/', UNAVAILABLE, DOWN],
    ['/releases/lit-ui-router/latest', UNAVAILABLE, DOWN],
    ['/gh/releases/lit-ui-router/latest', UNAVAILABLE, DOWN],
  ] as const)
    it(`answers ${path}${ledger ? ' on an unreadable ledger' : ''} with the ${status} problem "${title}"`, async () => {
      const response = await json(path, { ledger });

      assert.equal(response.status, status);
      assert.equal(response.headers.get('Content-Type'), PROBLEM);
      assert.deepEqual(await response.json(), {
        type: 'about:blank',
        title,
        status,
      });
    });

  it('lets application/problem+json choose the problem body, and only of an error', async () => {
    const miss = await serve('/releases/lit-ui-router/9.9.9/', {
      accept: PROBLEM,
    });

    assert.equal(miss.status, 404);
    assert.equal(miss.headers.get('Content-Type'), PROBLEM);

    const found = await serve(VERSION, { accept: PROBLEM });

    assert.equal(found.status, 200);
    assert.equal(found.headers.get('Content-Type'), HTML);
  });

  it('answers HEAD with the problem headers and no body', async () => {
    const response = await json('/releases/lit-ui-router/9.9.9/', {
      method: 'HEAD',
    });

    assert.equal(response.status, 404);
    assert.equal(response.headers.get('Content-Type'), PROBLEM);
    assert.equal(response.body, null);
  });
});

describe('the Accept header on the release pages', () => {
  const BROWSER =
    'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';

  for (const [accept, type] of [
    [undefined, HTML],
    ['*/*', HTML],
    [BROWSER, HTML],
    ['application/json', HAL],
    ['application/hal+json', HAL],
    ['application/*', HAL],
    ['application/json, text/html;q=0.9', HAL],
    ['text/html, application/json', HTML],
    ['application/json;q=0, */*', HTML],
    // Nothing the page offers: the page, in this slice.
    ['text/markdown', HTML],
    ['', HTML],
  ] as const)
    it(`answers Accept: ${accept ?? '(none)'} with ${type}`, async () => {
      const response = await serve(VERSION, { accept });

      assert.equal(response.status, 200);
      assert.equal(response.headers.get('Content-Type'), type);
    });

  it('answers a request that names no JSON the bytes it answers one with no Accept', async () => {
    const plain = await (await serve(VERSION)).text();

    for (const accept of [
      '*/*',
      BROWSER,
      'text/markdown',
      'text/html, application/json',
    ])
      assert.equal(
        await (await serve(VERSION, { accept })).text(),
        plain,
        accept,
      );

    getByText(parseHtml(plain).body, 'lit-ui-router@1.10.0', {
      selector: 'h1',
    });
  });

  it('answers the page for JSON on a state with no representation', async () => {
    for (const path of [
      '/releases/',
      '/releases/lit-ui-router/',
      '/releases/lit-ui-router/diff/1.9.0...1.10.0/',
    ]) {
      const response = await json(path);

      assert.equal(response.status, 200, path);
      assert.equal(response.headers.get('Content-Type'), HTML, path);
      assert.equal(response.headers.get('Link'), null, path);
      assert.equal(
        await response.text(),
        await (await serve(path)).text(),
        path,
      );
    }
  });

  it('varies every page and error on Accept, as HTML too', async () => {
    for (const [path, status, ledger] of [
      ['/releases/', 200],
      ['/releases/lit-ui-router/', 200],
      [VERSION, 200],
      ['/releases/lit-ui-router/diff/1.9.0...1.10.0/', 200],
      ['/releases/lit-ui-router/9.9.9/', 404],
      ['/releases/lit-ui-router%/', 400],
      ['/releases/not-a-package/latest', 404],
      ['/gh/releases/', 404],
      [VERSION, 503, DOWN],
    ] as const) {
      const response = await serve(path, { ledger });

      assert.equal(response.status, status, path);
      assert.equal(response.headers.get('Content-Type'), HTML, path);
      assert.equal(response.headers.get('Vary'), 'Accept', path);
    }
  });

  it('negotiates no redirect and no response state', async () => {
    const slash = await json('/releases/lit-ui-router/1.10.0');

    assert.equal(slash.status, 308);
    assert.equal(slash.headers.get('Location'), VERSION);
    assert.equal(slash.headers.get('Vary'), null);

    // The dist-tag urls reach the newest version's document through their redirect.
    const latest = await json('/releases/lit-ui-router/latest');

    assert.equal(latest.status, 302);
    assert.equal(latest.headers.get('Location'), VERSION);
    assert.equal(latest.headers.get('Vary'), null);

    const reversed = await json('/releases/lit-ui-router/diff/1.10.0...1.9.0/');

    assert.equal(reversed.status, 308);
    assert.equal(reversed.headers.get('Vary'), null);
  });

  it('points the HTML of a state with a representation at it, at 200 only', async () => {
    assert.equal(
      (await serve(VERSION)).headers.get('Link'),
      `<${VERSION}>; rel="alternate"; type="application/hal+json"`,
    );
    assert.equal(
      (await serve(`${VERSION}?prereleases=show`)).headers.get('Link'),
      `<${VERSION}>; rel="alternate"; type="application/hal+json"`,
    );

    for (const [path, ledger] of [
      ['/releases/lit-ui-router/'],
      ['/releases/lit-ui-router/9.9.9/'],
      [VERSION, DOWN],
    ] as const)
      assert.equal(
        (await serve(path, { ledger })).headers.get('Link'),
        null,
        path,
      );

    assert.equal((await json(VERSION)).headers.get('Link'), null);
  });
});

describe('the version page and the edge cache', () => {
  it('keeps neither the document nor the page, so the two never share an entry', async () => {
    const memory = memoryEdge();

    const through = (accept?: string) =>
      serveReleases(
        new Request(`${ORIGIN}${VERSION}`, {
          headers: accept === undefined ? {} : { Accept: accept },
        }),
        fixtureLedger,
        NO_DIFFS,
        fixtureNotes,
        memory.edge,
      );

    const types = [];

    for (const accept of ['application/json', undefined, 'application/json'])
      types.push((await through(accept))?.headers.get('Content-Type'));

    await memory.settled();

    assert.deepEqual(types, [HAL, HTML, HAL]);
    assert.deepEqual(memory.calls, []);
    assert.equal(memory.entries.size, 0);
  });

  it('keeps no problem body for a url whose answer it would keep', async () => {
    const memory = memoryEdge();

    const response = await serveReleases(
      new Request(`${ORIGIN}/gh/releases/not-a-package/latest`, {
        headers: { Accept: 'application/json' },
      }),
      fixtureLedger,
      NO_DIFFS,
      fixtureNotes,
      memory.edge,
    );

    await memory.settled();

    assert.equal(response?.headers.get('Content-Type'), PROBLEM);
    assert.equal(memory.entries.size, 0);
  });

  it('gives no state both a representation and a cache key', () => {
    const states = [RELEASES_MOUNT, GH_MOUNT].flatMap((mount) =>
      releaseStates(mount, fixtureLedger, NO_DIFFS, fixtureNotes),
    );

    assert.deepEqual(
      states.flatMap(({ name, representations }) =>
        representations ? [name] : [],
      ),
      ['releases.package.version'],
    );
    assert.deepEqual(
      states.flatMap(({ name, representations, cacheKey }) =>
        representations && cacheKey ? [name] : [],
      ),
      [],
    );
  });
});

describe('the ledger reads of a version page', () => {
  const counted = () => {
    const reads: string[] = [];

    const ledger: LedgerReader = {
      packages: () => {
        reads.push('packages');

        return fixtureLedger.packages();
      },
      distTags: (name) => {
        reads.push('distTags');

        return fixtureLedger.distTags(name);
      },
      tagged: (name, tag) => {
        reads.push('tagged');

        return fixtureLedger.tagged(name, tag);
      },
      versions: (name) => {
        reads.push('versions');

        return fixtureLedger.versions(name);
      },
      publishRun: (name, version) => {
        reads.push('publishRun');

        return (
          fixtureLedger.publishRun?.(name, version) ?? Promise.resolve(null)
        );
      },
      recent: (limit) => {
        reads.push('recent');

        return fixtureLedger.recent(limit);
      },
    };

    return { reads, ledger };
  };

  // The root state's packages, the package's versions and dist-tags, the latest row and the publish run.
  const READS = ['distTags', 'packages', 'publishRun', 'tagged', 'versions'];

  for (const accept of [undefined, 'application/json'])
    it(`makes five, one each, for Accept: ${accept ?? '(none)'}`, async () => {
      const { reads, ledger } = counted();

      await serve(VERSION, { accept, ledger });

      assert.deepEqual([...reads].sort(), READS);
    });

  it('makes the same reads for a miss, whichever body answers it', async () => {
    for (const accept of [undefined, 'application/json']) {
      const { reads, ledger } = counted();

      await serve('/releases/lit-ui-router/9.9.9/', { accept, ledger });

      assert.deepEqual([...reads].sort(), READS);
    }
  });
});
