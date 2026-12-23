import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { getByRole, getByText } from '@testing-library/dom';
import { parseHtml } from '@tools/lit-test-env/parse-html.ts';
import {
  ghState,
  npmState,
  type Status,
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

/** The fixture ledger with `row` in place of the row for its version. */
const ledgerServing = (row: LedgerVersion): LedgerReader => ({
  ...fixtureLedger,
  versions: async (name) =>
    (await fixtureLedger.versions(name)).map((candidate) =>
      candidate.version === row.version ? row : candidate,
    ),
});

/** The fixture ledger with lit-ui-router@1.10.0 replaced by `base`, read as the ledger's view derives it. */
const ledgerWith = (base: VersionRow): LedgerReader =>
  ledgerServing({
    ...base,
    name: 'lit-ui-router',
    version: '1.10.0',
    npm_state: npmState(base),
    gh_state: ghState(base),
    status: statusOf(base),
  });

const released = FIXTURE_ROWS.find(({ version }) => version === '1.10.0');

assert.ok(released);

/** The version page's url as a client may spell it: the same path, with its hyphens percent-encoded. */
const ENCODED = '/releases/lit%2Dui%2Drouter/1.10.0/';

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

  it('promises no change for a status it does not know, and keeps the answer like the page', async () => {
    const response = await json(VERSION, {
      // SAFETY: a ledger deployed ahead of this Worker may send a status its types lack.
      ledger: ledgerServing({ ...released, status: 'withdrawn' as Status }),
    });

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'public, max-age=60');
    assert.equal(response.headers.get('Retry-After'), null);

    const document = await documentOf(response);

    assert.equal(document.status, 'withdrawn');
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

  it('names a GitHub conflict by the document group that holds its facts', async () => {
    const document = await documentOf(
      await json(VERSION, {
        ledger: ledgerWith({ ...ROWS.released, gh_conflict: 'null' }),
      }),
    );

    assert.deepEqual(document.conflicts, ['github']);

    for (const region of document.conflicts)
      assert.notEqual(document[region], null, region);
  });

  it('answers null dist-tags, uncached, when their read fails, and takes finished from the row as before', async () => {
    const response = await json(VERSION, {
      ledger: {
        ...fixtureLedger,
        distTags: () => Promise.reject(new Error('dist-tags down')),
      },
    });

    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('Retry-After'), null);

    const document = await documentOf(response);

    assert.equal(document.npm?.distTags, null);
    // The row was read: `finished` and the npm region's own facts come from it, not from the dist-tags.
    assert.equal(document.status, 'released');
    assert.equal(document.finished, true);
    assert.equal(document.npm?.state, 'active');
    assert.equal(document.npm?.integrity, released.npm_integrity);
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

  it('spells its self link as the router does, whatever spelling asked for it', async () => {
    const response = await json(ENCODED);

    assert.equal(response.status, 200);

    const { _links: links } = await documentOf(response);

    assert.equal(links.self.href, VERSION);
    assert.equal(links.package.href, '/releases/lit-ui-router/');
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
      title: 'Not Found',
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
      title: 'Service Unavailable',
      status: 503,
      detail: 'The release ledger is unavailable.',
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

  for (const column of ['npm_integrity', 'gh_published_at'] as const)
    it(`answers a row whose ${column} is missing with a 500 problem, logged and uncached, though its page renders`, async (t) => {
      const logged: string[] = [];

      t.mock.method(console, 'error', (message: string, error: Error) => {
        logged.push(`${message}: ${error.name}: ${error.message}`);
      });

      // The ledger's CHECK constraints refuse this row: its region is recorded without the fact.
      const ledger = ledgerServing({ ...released, [column]: null });

      for (const method of ['GET', 'HEAD']) {
        const response = await json(VERSION, { ledger, method });

        assert.equal(response.status, 500, method);
        assert.equal(response.headers.get('Content-Type'), PROBLEM, method);
        assert.equal(response.headers.get('Cache-Control'), 'no-store', method);
        assert.equal(response.headers.get('Vary'), 'Accept', method);
        assert.equal(response.headers.get('Retry-After'), null, method);

        if (method === 'HEAD') assert.equal(response.body, null);
        else
          assert.deepEqual(await response.json(), {
            type: 'about:blank',
            title: 'Internal Server Error',
            status: 500,
          });
      }

      const line = `no JSON for releases.package.version at ${VERSION}: TypeError: the ledger row has no ${column}`;

      assert.deepEqual(logged, [line, line]);

      const page = await serve(VERSION, { ledger });

      assert.equal(page.status, 200);
      assert.equal(page.headers.get('Content-Type'), HTML);
    });

  const MISSING = {
    type: 'about:blank',
    title: 'Not Found',
    status: 404,
    detail: 'Not in the release ledger.',
  };

  const UNMATCHED = { type: 'about:blank', title: 'Not Found', status: 404 };

  const UNAVAILABLE = {
    type: 'about:blank',
    title: 'Service Unavailable',
    status: 503,
    detail: 'The release ledger is unavailable.',
  };

  for (const [path, problem, ledger] of [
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
    it(`answers ${path}${ledger ? ' on an unreadable ledger' : ''} with the ${problem.status} problem that says ${'detail' in problem ? `"${problem.detail}"` : 'no more'}`, async () => {
      const response = await json(path, { ledger });

      assert.equal(response.status, problem.status);
      assert.equal(response.headers.get('Content-Type'), PROBLEM);
      assert.deepEqual(await response.json(), problem);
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

  /** Every kind of page and error the mounts render, with its status. */
  const PAGES = [
    ['/releases/', 200],
    ['/releases/lit-ui-router/', 200],
    [VERSION, 200],
    ['/releases/lit-ui-router/diff/1.9.0...1.10.0/', 200],
    ['/releases/lit-ui-router/9.9.9/', 404],
    ['/releases/lit-ui-router%/', 400],
    ['/releases/not-a-package/latest', 404],
    ['/gh/releases/', 404],
    [VERSION, 503, DOWN],
  ] as const;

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
    // negotiator's reading, as www/DEPLOY.md states it: a parameter the offered type lacks matches nothing, and `*/*` outranks a lower q.
    ['application/json;charset=utf-8', HTML],
    ['text/html;q=0.9, */*', HAL],
    // Nothing the page offers: the page, in this slice.
    ['text/markdown', HTML],
    ['', HTML],
  ] as const)
    it(`answers Accept: ${accept ?? '(none)'} with ${type}`, async () => {
      const response = await serve(VERSION, { accept });

      assert.equal(response.status, 200);
      assert.equal(response.headers.get('Content-Type'), type);
    });

  for (const [path, status, ledger] of PAGES)
    it(`answers ${path} at ${status} the same bytes for every Accept that names no JSON first`, async () => {
      const plain = await serve(path, { ledger });
      const body = await plain.text();

      assert.equal(plain.status, status);
      assert.notEqual(body, '');

      for (const accept of [
        '*/*',
        BROWSER,
        'text/html',
        'text/markdown',
        'text/html, application/json',
        '',
      ]) {
        const response = await serve(path, { accept, ledger });

        assert.equal(response.status, status, accept);
        assert.equal(response.headers.get('Content-Type'), HTML, accept);
        assert.equal(await response.text(), body, accept);
      }
    });

  it('renders the version page for a request with no Accept', async () => {
    const { body } = parseHtml(await (await serve(VERSION)).text());

    getByText(body, 'lit-ui-router@1.10.0', { selector: 'h1' });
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
    for (const [path, status, ledger] of PAGES) {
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
    assert.equal(
      (await serve(ENCODED)).headers.get('Link'),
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
