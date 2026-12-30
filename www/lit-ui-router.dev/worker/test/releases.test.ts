import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import {
  getAllByRole,
  getByRole,
  getByText,
  queryAllByRole,
  queryByRole,
  queryByText,
  within,
} from '@testing-library/dom';
import { render } from '@lit-labs/ssr';
import { collectResult } from '@lit-labs/ssr/lib/render-result.js';
import { parseHtml } from '@tools/lit-test-env/parse-html.ts';
import { UIRouterLit } from 'lit-ui-router/pure';
import { installServerLocation } from 'ui-router-server/location';
import { LAYOUT } from '@www/release-diffs.lit-ui-router.dev/layout';

import {
  COPYRIGHT,
  FOOTER_BAR,
  FOOTER_REFERENCES,
} from '../../catalog/footer.ts';
import { FLAMES_MARK } from '../../catalog/mark.ts';
import { NAV } from '../../catalog/navigation.ts';
import { PACKAGES } from '../../catalog/packages.ts';
import '../dom-shim.ts';
import type { ReleaseDiffs } from '../releases/diff-data.ts';
import type { NotesReader } from '../releases/notes.ts';
import {
  DIFF_SCRIPT,
  releaseDocument,
  STYLESHEET,
} from '../releases/document.ts';
import {
  type LedgerReader,
  type LedgerVersion,
  latestOf,
  NotInLedger,
  previousIn,
  recentOf,
  versionIn,
  versionsOf,
} from '../releases/ledger.ts';
import { FRESH_MS, KEEP_MS, STORED_AT } from '../releases/edge-cache.ts';
import { releaseNotes } from '../../.vitepress/changelog.ts';
import { RECENT_PARAM, RELEASES_MOUNT, urlConfig } from '../releases/routes.ts';
import { serveReleases } from '../releases/serve.ts';
import { releaseStates } from '../releases/states.ts';
import { diffUrl, RecentReleasesView, REPOSITORY } from '../releases/views.ts';
import {
  FIXTURE_ROWS,
  FIXTURE_RUN,
  fixtureLedger,
} from './ledger-stub/rows.ts';
import { memoryEdge } from './memory-cache.ts';
import { fixtureNotes } from './notes-stub.ts';

const ORIGIN = 'http://docs.test';

// The pages never read a diff; the data routes have their own suite.
const unread = (pair: { name: string; from: string; to: string }) =>
  Promise.reject(new Error(`read ${pair.name}@${pair.from}...${pair.to}`));

const NO_DIFFS: ReleaseDiffs = {
  index: unread,
  files: unread,
  patch: unread,
};

const serve = (path: string, init?: RequestInit, ledger = fixtureLedger) =>
  serveReleases(
    new Request(`${ORIGIN}${path}`, init),
    ledger,
    NO_DIFFS,
    fixtureNotes,
  );

const DOWN: LedgerReader = {
  packages: () => Promise.reject(new Error('ledger down')),
  distTags: () => Promise.reject(new Error('ledger down')),
  tagged: () => Promise.reject(new Error('ledger down')),
  versions: () => Promise.reject(new Error('ledger down')),
  recent: () => Promise.reject(new Error('ledger down')),
};

describe('the ledger queries', () => {
  it('orders versions newest first by semver precedence', async () => {
    const versions = await versionsOf(fixtureLedger)({ pkg: 'lit-ui-router' });

    assert.deepEqual(
      versions.map(({ version }) => version),
      ['1.11.0-rc.0', '1.10.0', '1.9.0', '1.2.0'],
    );
    await assert.rejects(
      versionsOf(fixtureLedger)({ pkg: 'not-a-package' }),
      NotInLedger,
    );
  });

  it('rejects a version the ledger has no row for', async () => {
    const versions = await versionsOf(fixtureLedger)({ pkg: 'lit-ui-router' });

    assert.equal(
      versionIn(versions, { pkg: 'lit-ui-router', version: '1.10.0' }).version,
      '1.10.0',
    );
    assert.throws(
      () => versionIn(versions, { pkg: 'lit-ui-router', version: '9.9.9' }),
      NotInLedger,
    );
  });

  it("reads latest from npm's dist-tag", async () => {
    assert.equal(
      (await latestOf(fixtureLedger)({ pkg: 'lit-ui-router' })).version,
      '1.10.0',
    );
    await assert.rejects(
      latestOf(fixtureLedger)({ pkg: 'ui-router-signals' }),
      NotInLedger,
    );
  });

  const [released] = FIXTURE_ROWS;
  assert.ok(released);

  const publishedOn = (name: string, version: string, day: number) => ({
    ...released,
    name,
    version,
    npm_published_at: `2026-03-${String(day).padStart(2, '0')}T12:00:00.000Z`,
  });

  it('reads the recent releases in the order the ledger gives, stable only, up to the limit', async () => {
    const asked: number[] = [];

    const ledger: LedgerReader = {
      ...fixtureLedger,
      recent: (limit) => {
        asked.push(limit);

        return Promise.resolve([
          publishedOn('ui-router-server', '0.4.0', 9),
          publishedOn('lit-ui-router', '2.0.0-rc.0', 8),
          publishedOn('lit-ui-router', '1.12.0-canary.3', 7),
          publishedOn('lit-ui-router', '1.11.0', 6),
          publishedOn('ui-router-server', '0.3.1', 5),
        ]);
      },
    };

    const recent = await recentOf(ledger)({ limit: 2 });

    assert.deepEqual(asked, [2]);
    assert.deepEqual(
      recent?.map(({ name, version }) => `${name}@${version}`),
      ['ui-router-server@0.4.0', 'lit-ui-router@1.11.0'],
    );
  });

  it('reads no recent releases, without failing, from a ledger that cannot list them', async () => {
    assert.equal(await recentOf(DOWN)({ limit: 10 }), null);

    // A deployed ledger from before the query has no such method.
    const older = { ...fixtureLedger, recent: undefined };

    // SAFETY: the binding is typed by this interface, not by what the deployed ledger serves.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the object deliberately lacks a method the interface requires
    const ledger = older as unknown as LedgerReader;

    assert.equal(await recentOf(ledger)({ limit: 10 }), null);
  });
});

describe('the diff links', () => {
  const [base] = FIXTURE_ROWS;
  assert.ok(base);

  const at = (version: string) => ({ ...base, version });

  // Newest first, as versionsOf orders them.
  const versions = ['2.0.0', '2.0.0-rc.1', '2.0.0-rc.0', '1.10.0'].map(at);

  const previous = (version: string) =>
    previousIn(versions, at(version))?.version ?? null;

  it('compares a stable version with the previous stable one', () => {
    assert.equal(previous('2.0.0'), '1.10.0');
  });

  it('compares a prerelease with the version just before it', () => {
    assert.equal(previous('2.0.0-rc.1'), '2.0.0-rc.0');
    assert.equal(previous('2.0.0-rc.0'), '1.10.0');
  });

  it('has nothing to compare the first version, or an unlisted one, with', () => {
    assert.equal(previous('1.10.0'), null);
    assert.equal(previous('9.9.9'), null);
  });

  it("links DiffsHub's compare between two tags", () => {
    assert.equal(
      diffUrl(at('1.9.0'), at('1.10.0')),
      'https://diffshub.com/simshanith/lit-ui-router/compare/lit-ui-router%401.9.0...lit-ui-router%401.10.0',
    );
  });

  it('links nothing when either version has no tag recorded', () => {
    assert.equal(
      diffUrl({ ...at('1.9.0'), git_sha: null }, at('1.10.0')),
      null,
    );
    assert.equal(
      diffUrl(at('1.9.0'), { ...at('1.10.0'), git_sha: null }),
      null,
    );
  });
});

const GITHUB = 'https://github.com/simshanith/lit-ui-router/releases/tag';

const DIFFS = 'https://diffshub.com/simshanith/lit-ui-router/compare';

const FILES = '/releases/lit-ui-router/diff';

describe('the /releases verdicts', () => {
  const cases = [
    ['/releases', 308, '/releases/'],
    ['/releases/', 200, null],
    ['/releases/lit-ui-router', 308, '/releases/lit-ui-router/'],
    ['/releases/lit-ui-router/', 200, null],
    ['/releases/ui-router-server/', 200, null],
    ['/releases/lit-ui-router/1.10.0', 308, '/releases/lit-ui-router/1.10.0/'],
    ['/releases/lit-ui-router/1.10.0/', 200, null],
    ['/releases/lit-ui-router/latest', 302, '/releases/lit-ui-router/1.10.0/'],
    ['/releases/lit-ui-router/latest/', 302, '/releases/lit-ui-router/1.10.0/'],
    [
      '/releases/lit-ui-router/next',
      302,
      '/releases/lit-ui-router/1.11.0-rc.0/',
    ],
    [
      '/releases/lit-ui-router/next/',
      302,
      '/releases/lit-ui-router/1.11.0-rc.0/',
    ],
    ['/releases/lit-ui-router/canary/', 404, null],
    ['/releases/ui-router-server/next', 404, null],
    ['/releases/lit-ui-router/9.9.9/', 404, null],
    ['/releases/ui-router-signals/latest', 404, null],
    ['/releases/ui-router-signals/', 404, null],
    ['/releases/not-a-package/', 404, null],
    ['/releases/lit-ui-router/1.10.0/elsewhere', 404, null],
  ] as const;

  for (const [path, status, location] of cases) {
    it(`answers ${path} with ${status}`, async () => {
      const response = await serve(path);

      assert.equal(response?.status, status);
      assert.equal(response?.headers.get('Location'), location);
    });
  }

  it('keeps the request search on a redirect', async () => {
    const response = await serve('/releases/lit-ui-router/latest?ref=badge');

    assert.equal(
      response?.headers.get('Location'),
      '/releases/lit-ui-router/1.10.0/?ref=badge',
    );
    assert.equal(response?.headers.get('Cache-Control'), 'public, max-age=60');
  });

  it('redirects a dist-tag as it does latest, search kept', async () => {
    const response = await serve('/releases/lit-ui-router/next?ref=badge');

    assert.equal(
      response?.headers.get('Location'),
      '/releases/lit-ui-router/1.11.0-rc.0/?ref=badge',
    );
    assert.equal(response?.headers.get('Cache-Control'), 'public, max-age=60');
  });

  it('reads a segment that parses as a version as one, whatever the tags say', async () => {
    const tags: string[] = [];

    const response = await serve('/releases/lit-ui-router/1.9.0/', undefined, {
      ...fixtureLedger,
      tagged: (name, tag) => {
        tags.push(tag);

        return fixtureLedger.tagged(name, tag === 'latest' ? tag : 'next');
      },
    });

    assert.equal(response?.status, 200);
    assert.deepEqual(tags, ['latest']);
  });

  it('passes paths outside the mounts to the host', async () => {
    assert.equal(await serve('/app/welcome'), null);
    assert.equal(await serve('/ghost'), null);
    assert.equal(await serve('/releasesx/'), null);
  });

  it('answers only GET and HEAD', async () => {
    const response = await serve('/releases/', { method: 'POST' });

    assert.equal(response?.status, 405);
    assert.equal(response?.headers.get('Allow'), 'GET, HEAD');
  });

  it('answers HEAD with headers and no body', async () => {
    const response = await serve('/releases/', { method: 'HEAD' });

    assert.equal(response?.status, 200);
    assert.equal(response?.body, null);
  });

  for (const url of [
    '/releases/lit-ui-router%/',
    '/releases/lit-ui-router/?prereleases=100%',
    '/releases/lit-ui-router/diff?from=100%',
  ])
    it(`answers ${url}, which its route cannot decode, with the not-found page at 400`, async () => {
      const response = await serve(url);

      assert.equal(response?.status, 400);
      getByRole(parseHtml((await response?.text()) ?? '').body, 'heading', {
        level: 1,
        name: 'Not found',
      });
    });

  it('answers 503 while the ledger cannot be read', async () => {
    const response = await serve('/releases/lit-ui-router/', {}, DOWN);

    assert.equal(response?.status, 503);
    assert.equal(response?.headers.get('Cache-Control'), 'no-store');
    getByRole(parseHtml((await response?.text()) ?? '').body, 'heading', {
      level: 1,
      name: 'Releases are unavailable',
    });
  });
});

describe('the /releases/<pkg>/diff redirects', () => {
  const diff = '/releases/lit-ui-router/diff';

  const cases = [
    [`${diff}?from=1.9.0&to=1.10.0`, 302, `${FILES}/1.9.0...1.10.0/`],
    [
      `${diff}/?from=1.9.0&to=1.10.0&via=diffshub`,
      302,
      `${DIFFS}/lit-ui-router%401.9.0...lit-ui-router%401.10.0`,
    ],
    [
      `${diff}?from=1.10.0&to=1.11.0-rc.0&via=files`,
      302,
      `${FILES}/1.10.0...1.11.0-rc.0/`,
    ],
    [
      `${diff}/?from=1.10.0&to=1.9.0&via=files`,
      302,
      `${FILES}/1.9.0...1.10.0/`,
    ],
    [
      `${diff}?from=1.11.0-rc.0&to=1.10.0&via=diffshub`,
      302,
      `${DIFFS}/lit-ui-router%401.10.0...lit-ui-router%401.11.0-rc.0`,
    ],
    [`${diff}?from=1.10.0&to=1.10.0`, 404, null],
    [`${diff}?from=1.10.0&to=1.10.0&via=diffshub`, 404, null],
    [`${diff}?from=1.9.0&to=9.9.9`, 404, null],
    [`${diff}?from=9.9.9&to=1.10.0&via=diffshub`, 404, null],
    [`${diff}?from=1.9.0`, 404, null],
    [diff, 404, null],
    [`${diff}?from=1.9.0&to=1.10.0&via=github`, 404, null],
    [`${diff}?from=1.9.0&from=1.2.0&to=1.10.0`, 404, null],
    ['/releases/not-a-package/diff?from=1.9.0&to=1.10.0', 404, null],
  ] as const;

  for (const [path, status, location] of cases) {
    it(`answers ${path} with ${status}`, async () => {
      const response = await serve(path);

      assert.equal(response?.status, status);
      assert.equal(response?.headers.get('Location'), location);
    });
  }

  it('drops the request search and caches like the pages', async () => {
    const response = await serve(`${diff}?from=1.9.0&to=1.10.0&ref=form`);

    assert.equal(response?.headers.get('Location'), `${FILES}/1.9.0...1.10.0/`);
    assert.equal(response?.headers.get('Cache-Control'), 'public, max-age=60');
  });

  const without = (field: 'git_sha' | 'npm_integrity'): LedgerReader => ({
    ...fixtureLedger,
    versions: async (name) =>
      (await fixtureLedger.versions(name)).map((row) =>
        row.version === '1.9.0' ? { ...row, [field]: null } : row,
      ),
  });

  it('answers 404 for a DiffsHub compare whose tag the ledger lacks', async () => {
    const ledger = without('git_sha');

    assert.equal(
      (await serve(`${diff}?from=1.9.0&to=1.10.0&via=diffshub`, {}, ledger))
        ?.status,
      404,
    );
    assert.equal(
      (await serve(`${diff}?from=1.9.0&to=1.10.0`, {}, ledger))?.status,
      302,
    );
  });

  it('answers 404 for a published-files diff of a version npm lacks', async () => {
    const response = await serve(
      `${diff}?from=1.9.0&to=1.10.0`,
      {},
      without('npm_integrity'),
    );

    assert.equal(response?.status, 404);
  });

  it('reads the versions once', async () => {
    const reads: string[] = [];

    const ledger: LedgerReader = {
      ...fixtureLedger,
      tagged: (name, tag) => {
        reads.push('tagged');

        return fixtureLedger.tagged(name, tag);
      },
      versions: (name) => {
        reads.push('versions');

        return fixtureLedger.versions(name);
      },
    };

    await serve(`${diff}?from=1.9.0&to=1.10.0`, {}, ledger);

    assert.deepEqual(reads, ['versions']);
  });

  it('answers HEAD with the redirect and no body', async () => {
    const response = await serve(`${diff}?from=1.9.0&to=1.10.0`, {
      method: 'HEAD',
    });

    assert.equal(response?.status, 302);
    assert.equal(response?.body, null);
  });
});

describe('the /releases/<pkg>/diff/<from>...<to> pages', () => {
  const cases = [
    [`${FILES}/1.9.0...1.10.0/`, 200, null],
    [`${FILES}/1.9.0...1.10.0/?files=js`, 200, null],
    [`${FILES}/1.10.0...1.11.0-rc.0/`, 200, null],
    [`${FILES}/1.2.0...1.10.0/`, 200, null],
    [`${FILES}/1.10.0...1.2.0/`, 308, `${FILES}/1.2.0...1.10.0/`],
    [`${FILES}/1.10.0...1.2.0`, 308, `${FILES}/1.10.0...1.2.0/`],
    [
      `${FILES}/1.11.0-rc.0...1.10.0/?files=js`,
      308,
      `${FILES}/1.10.0...1.11.0-rc.0/?files=js`,
    ],
    [`${FILES}/1.10.0...1.10.0/`, 404, null],
    [`${FILES}/1.9.0...1.10.0`, 308, `${FILES}/1.9.0...1.10.0/`],
    [`${FILES}/1.9.0...1.10.0?ref=x`, 308, `${FILES}/1.9.0...1.10.0/?ref=x`],
    [`${FILES}/1.9.0...9.9.9/`, 404, null],
    [`${FILES}/9.9.9...1.10.0/`, 404, null],
    [`${FILES}/1.10.0...9.9.9/`, 404, null],
    [`${FILES}/1.9.0..1.10.0/`, 404, null],
    [`${FILES}/1.9.0.../`, 404, null],
    ['/releases/not-a-package/diff/1.9.0...1.10.0/', 404, null],
  ] as const;

  for (const [path, status, location] of cases) {
    it(`answers ${path} with ${status}`, async () => {
      const response = await serve(path);

      assert.equal(response?.status, status);
      assert.equal(response?.headers.get('Location'), location);
    });
  }

  it('renders a shell the diff script fills in', async () => {
    const response = await serve(`${FILES}/1.9.0...1.10.0/`);
    const doc = parseHtml((await response?.text()) ?? '');

    assert.equal(
      response?.headers.get('Content-Type'),
      'text/html; charset=utf-8',
    );
    assert.equal(response?.headers.get('Cache-Control'), 'public, max-age=60');
    assert.equal(doc.title, 'lit-ui-router 1.9.0...1.10.0 | Lit UI Router');
    // A meta element has no role.
    assert.equal(
      doc.querySelector('meta[name="robots"]')?.getAttribute('content'),
      'noindex',
    );

    const shell = getByRole(doc.body, 'region', { name: 'Changed files' });

    // The script finds its host and controls by class and data attributes, which carry no role.
    assert.ok(shell.classList.contains('npm-diff'));
    assert.ok(shell.hasAttribute('data-npm-diff'));
    assert.deepEqual(
      ['data-package', 'data-from', 'data-to'].map((name) =>
        shell.getAttribute(name),
      ),
      ['lit-ui-router', '1.9.0', '1.10.0'],
    );
    assert.deepEqual(
      getAllByRole(shell, 'status').map((status) => status.textContent),
      ['Loading the diff…', ''],
    );

    // A parsed document runs no script, so <noscript> holds markup.
    assert.equal(
      getByRole(shell, 'link', { name: 'Download the patch' }).getAttribute(
        'href',
      ),
      `${LAYOUT}/patch`,
    );

    // Both start hidden, and a hidden element computes no accessible name.
    assert.equal(queryByRole(shell, 'group'), null);
    assert.equal(queryByRole(shell, 'navigation'), null);

    const filter = getByRole(shell, 'group', { hidden: true });
    assert.ok(filter.hidden);
    assert.ok(filter.classList.contains('diff-filter'));
    getByText(filter, 'Show', { selector: 'legend' });

    const nav = getByRole(shell, 'navigation', { hidden: true });
    assert.ok(nav.hidden);
    assert.ok(nav.classList.contains('diff-nav'));
    assert.equal(nav.getAttribute('aria-label'), 'Files');

    assert.equal(
      getByRole(doc.body, 'link', { name: 'on DiffsHub' }).getAttribute('href'),
      `${DIFFS}/lit-ui-router%401.9.0...lit-ui-router%401.10.0`,
    );
    assert.equal(
      within(getByRole(doc.body, 'navigation', { name: 'Breadcrumb' }))
        .getByRole('link', { name: 'lit-ui-router' })
        .getAttribute('href'),
      '/releases/lit-ui-router/',
    );
  });

  // 1.9.0 gains a section, so a range can hold two versions with notes.
  const twoNoted: NotesReader = async (name) => ({
    ...(await fixtureNotes(name)),
    '1.9.0': { date: '2026-02-01', html: '<p>Deprecated since.</p>\n' },
  });

  const comparePage = async (path: string, notes = fixtureNotes) => {
    const response = await serveReleases(
      new Request(`${ORIGIN}${path}`),
      fixtureLedger,
      NO_DIFFS,
      notes,
    );

    return {
      location: response?.headers.get('Location'),
      doc: parseHtml((await response?.text()) ?? ''),
    };
  };

  const noted = (doc: Document) =>
    getAllByRole(doc.body, 'article').map((article) =>
      article.getAttribute('aria-labelledby'),
    );

  it("shows each version's notes once, newest first, folded above the diff", async () => {
    const { doc } = await comparePage(
      `${FILES}/1.2.0...1.11.0-rc.0/`,
      twoNoted,
    );

    const main = getByRole(doc.body, 'main');
    const notes = getByRole(main, 'group', { name: 'Release notes' });

    assert.equal(notes.tagName, 'DETAILS');
    assert.equal(notes.hasAttribute('open'), false);
    within(notes).getByRole('heading', { level: 2, name: 'Release notes' });
    within(notes).getByText('2 versions');
    assert.deepEqual(noted(doc), ['v1.10.0', 'v1.9.0']);

    // The older end of the range is the baseline, so its notes stay out.
    assert.deepEqual(
      within(notes)
        .getAllByRole('heading', { level: 3 })
        .map((heading) => heading.textContent),
      ['1.10.0', '1.9.0'],
    );
    assert.equal(within(notes).queryByText('first fix'), null);
    within(notes).getByRole('heading', { level: 4, name: 'Features' });
    within(notes).getByText('Deprecated since.');
    assert.equal(
      within(notes)
        .getByRole('link', { name: 'Release page for 1.10.0' })
        .getAttribute('href'),
      '/releases/lit-ui-router/1.10.0/',
    );

    // A version with no section is one line, as on the package page.
    assert.equal(
      within(notes)
        .getByRole('link', { name: 'lit-ui-router@1.11.0-rc.0' })
        .getAttribute('href'),
      '/releases/lit-ui-router/1.11.0-rc.0/',
    );

    assert.ok(
      notes.compareDocumentPosition(
        getByRole(main, 'region', { name: 'Changed files' }),
      ) & notes.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('opens the notes of a range with one noted version', async () => {
    const { doc } = await comparePage(`${FILES}/1.2.0...1.10.0/`);
    const notes = getByRole(doc.body, 'group', { name: 'Release notes' });

    assert.equal(notes.tagName, 'DETAILS');
    assert.equal(notes.hasAttribute('open'), true);
    within(notes).getByText('1 version');
    assert.deepEqual(noted(doc), ['v1.10.0']);
    assert.equal(
      within(notes)
        .getByRole('link', { name: 'lit-ui-router@1.9.0' })
        .getAttribute('href'),
      '/releases/lit-ui-router/1.9.0/',
    );
  });

  it('shows a reversed range the same versions, at the ordered url', async () => {
    const reversed = await comparePage(
      `${FILES}/1.11.0-rc.0...1.2.0/`,
      twoNoted,
    );

    assert.equal(reversed.location, `${FILES}/1.2.0...1.11.0-rc.0/`);

    const { doc } = await comparePage(reversed.location ?? '', twoNoted);

    assert.deepEqual(noted(doc), ['v1.10.0', 'v1.9.0']);
  });

  it('renders no notes section for a range with no noted version', async () => {
    const { doc } = await comparePage(`${FILES}/1.10.0...1.11.0-rc.0/`);
    const main = getByRole(doc.body, 'main');

    assert.equal(queryByRole(main, 'group', { name: 'Release notes' }), null);
    assert.equal(queryByRole(main, 'heading', { name: 'Release notes' }), null);
    assert.equal(queryByRole(main, 'article'), null);
    assert.equal(queryByRole(main, 'link', { name: /^lit-ui-router@/ }), null);
    getByRole(main, 'region', { name: 'Changed files' });
  });

  it('links no DiffsHub compare without both tags', async () => {
    const ledger: LedgerReader = {
      ...fixtureLedger,
      versions: async (name) =>
        (await fixtureLedger.versions(name)).map((row) =>
          row.version === '1.9.0' ? { ...row, git_sha: null } : row,
        ),
    };

    const response = await serve(`${FILES}/1.9.0...1.10.0/`, {}, ledger);

    assert.equal(response?.status, 200);
    assert.deepEqual(
      getAllByRole(parseHtml((await response?.text()) ?? '').body, 'link')
        .map((link) => link.getAttribute('href'))
        .filter((href) => href?.startsWith('https://diffshub.com/')),
      [],
    );
  });

  it('answers 404 for a version npm lacks', async () => {
    const ledger: LedgerReader = {
      ...fixtureLedger,
      versions: async (name) =>
        (await fixtureLedger.versions(name)).map((row) =>
          row.version === '1.9.0' ? { ...row, npm_integrity: null } : row,
        ),
    };

    const response = await serve(`${FILES}/1.9.0...1.10.0/`, {}, ledger);

    assert.equal(response?.status, 404);
    getByRole(parseHtml((await response?.text()) ?? '').body, 'heading', {
      level: 1,
      name: 'Not found',
    });
  });

  it('answers HEAD with headers and no body', async () => {
    const response = await serve(`${FILES}/1.9.0...1.10.0/`, {
      method: 'HEAD',
    });

    assert.equal(response?.status, 200);
    assert.equal(response?.body, null);
    assert.equal(
      (await serve(`${FILES}/1.9.0...9.9.9/`, { method: 'HEAD' }))?.status,
      404,
    );
  });

  it('answers 503 while the ledger cannot be read', async () => {
    const response = await serve(`${FILES}/1.9.0...1.10.0/`, {}, DOWN);

    assert.equal(response?.status, 503);
  });
});

describe('the /gh verdicts', () => {
  const cases = [
    [
      '/gh/releases/lit-ui-router/latest',
      302,
      `${GITHUB}/lit-ui-router%401.10.0`,
    ],
    [
      '/gh/releases/lit-ui-router/latest/',
      302,
      `${GITHUB}/lit-ui-router%401.10.0`,
    ],
    [
      '/gh/releases/ui-router-server/latest',
      302,
      `${GITHUB}/ui-router-server%400.3.0`,
    ],
    ['/gh/releases/ui-router-signals/latest', 404, null],
    ['/gh/releases/not-a-package/latest', 404, null],
    ['/gh', 404, null],
    ['/gh/', 404, null],
    ['/gh/releases', 404, null],
    ['/gh/releases/', 404, null],
    ['/gh/releases/lit-ui-router', 404, null],
    ['/gh/releases/lit-ui-router/', 404, null],
    ['/gh/releases/lit-ui-router/1.10.0/', 404, null],
    ['/gh/elsewhere', 404, null],
  ] as const;

  for (const [path, status, location] of cases) {
    it(`answers ${path} with ${status}`, async () => {
      const response = await serve(path);

      assert.equal(response?.status, status);
      assert.equal(response?.headers.get('Location'), location);
    });
  }

  it('drops the request search on the way to GitHub', async () => {
    const response = await serve('/gh/releases/lit-ui-router/latest?ref=badge');

    assert.equal(
      response?.headers.get('Location'),
      `${GITHUB}/lit-ui-router%401.10.0`,
    );
    assert.equal(response?.headers.get('Cache-Control'), 'public, max-age=60');
  });

  it('falls back to the version page, search kept, when the ledger records no GitHub release', async () => {
    const ledger: LedgerReader = {
      ...fixtureLedger,
      tagged: async (name, tag) => {
        const row = await fixtureLedger.tagged(name, tag);

        return row && { ...row, gh_url: null };
      },
    };

    const response = await serve(
      '/gh/releases/lit-ui-router/latest?ref=badge',
      {},
      ledger,
    );

    assert.equal(response?.status, 302);
    assert.equal(
      response?.headers.get('Location'),
      '/releases/lit-ui-router/1.10.0/?ref=badge',
    );
  });

  it('reads the ledger once', async () => {
    const reads: string[] = [];

    const ledger: LedgerReader = {
      ...fixtureLedger,
      packages: () => {
        reads.push('packages');

        return fixtureLedger.packages();
      },
      tagged: (name, tag) => {
        reads.push('tagged');

        return fixtureLedger.tagged(name, tag);
      },
      versions: (name) => {
        reads.push('versions');

        return fixtureLedger.versions(name);
      },
      recent: (limit) => {
        reads.push('recent');

        return fixtureLedger.recent(limit);
      },
    };

    await serve('/gh/releases/lit-ui-router/latest', {}, ledger);

    assert.deepEqual(reads, ['tagged']);
  });

  it('answers HEAD with the redirect and no body', async () => {
    const response = await serve('/gh/releases/lit-ui-router/latest', {
      method: 'HEAD',
    });

    assert.equal(response?.status, 302);
    assert.equal(
      response?.headers.get('Location'),
      `${GITHUB}/lit-ui-router%401.10.0`,
    );
    assert.equal(response?.body, null);
  });

  it('renders the 404 page for a path GitHub already answers', async () => {
    const response = await serve('/gh/releases/');

    getByRole(parseHtml((await response?.text()) ?? '').body, 'heading', {
      level: 1,
      name: 'Not found',
    });
    assert.equal(response?.headers.get('Cache-Control'), 'public, max-age=60');
  });

  it('answers 503 while the ledger cannot be read', async () => {
    const response = await serve('/gh/releases/lit-ui-router/latest', {}, DOWN);

    assert.equal(response?.status, 503);
    assert.equal(response?.headers.get('Cache-Control'), 'no-store');
    assert.equal(response?.headers.get('Location'), null);
  });
});

describe('the /gh urlPattern() matching', () => {
  const cases = [
    [
      '/gh/releases/%6Cit-ui-router/latest',
      302,
      `${GITHUB}/lit-ui-router%401.10.0`,
    ],
    [
      '/gh/releases/lit%2Dui-router/latest/',
      302,
      `${GITHUB}/lit-ui-router%401.10.0`,
    ],
    [
      '/gh//releases/lit-ui-router/latest',
      302,
      '/gh/releases/lit-ui-router/latest',
    ],
    ['/gh/releases/lit-ui-router%2Fx/latest', 404, null],
    ['/gh/releases/LIT-UI-ROUTER/latest', 404, null],
    ['/gh/Releases/lit-ui-router/latest', 404, null],
    ['/gh/releases/lit-ui-router/LATEST', 404, null],
    ['/gh/releases/lit-ui-router/latest//', 404, null],
    ['/gh/releases/lit-ui-router/latest/extra', 404, null],
    ['/gh/releases/lit-ui-router/latest.json', 404, null],
  ] as const;

  for (const [path, status, location] of cases) {
    it(`answers ${path} with ${status}`, async () => {
      const response = await serve(path);

      assert.equal(response?.status, status);
      assert.equal(response?.headers.get('Location'), location);
    });
  }

  it('answers an empty package segment with 404, without reading the ledger', async () => {
    for (const path of ['/gh/releases//latest', '/gh/releases//latest/']) {
      const response = await serve(path, {}, DOWN);

      assert.equal(response?.status, 404);
      assert.equal(response?.headers.get('Location'), null);
    }
  });
});

describe('the /gh edge cache', () => {
  const LATEST = '/gh/releases/lit-ui-router/latest';

  const counting = (base: LedgerReader = fixtureLedger) => {
    let reads = 0;

    const ledger: LedgerReader = {
      ...base,
      packages: () => {
        reads += 1;

        return base.packages();
      },
      tagged: (name, tag) => {
        reads += 1;

        return base.tagged(name, tag);
      },
      versions: (name) => {
        reads += 1;

        return base.versions(name);
      },
      recent: (limit) => {
        reads += 1;

        return base.recent(limit);
      },
    };

    return { ledger, reads: () => reads };
  };

  /** The fixture ledger with npm's `latest` moved to `version`. */
  const latestAt = (version: string): LedgerReader => ({
    ...fixtureLedger,
    tagged: async (name) =>
      (await fixtureLedger.versions(name)).find(
        (row) => row.version === version,
      ) ?? null,
  });

  const KEY = `${ORIGIN}${LATEST}`;

  const storedAt = (memory: ReturnType<typeof memoryEdge>) =>
    memory.entries.get(KEY)?.headers.get(STORED_AT);

  const serveVia = (
    memory: ReturnType<typeof memoryEdge>,
    path: string,
    ledger: LedgerReader,
    init?: RequestInit,
  ) =>
    serveReleases(
      new Request(`${ORIGIN}${path}`, init),
      ledger,
      NO_DIFFS,
      fixtureNotes,
      memory.edge,
    );

  it('writes a miss to the cache for a day, while the client keeps it 60 s', async () => {
    const memory = memoryEdge();
    const response = await serveVia(memory, LATEST, fixtureLedger);
    await memory.settled();

    assert.equal(response?.status, 302);
    assert.equal(response?.headers.get('Cache-Control'), 'public, max-age=60');
    assert.deepEqual(memory.calls, [`match GET ${KEY}`, `put GET ${KEY}`]);
    assert.equal(
      memory.entries.get(KEY)?.headers.get('Cache-Control'),
      'public, max-age=86400',
    );
    assert.equal(storedAt(memory), String(memory.edge.now()));
  });

  it('answers a fresh hit without reading the ledger, at the client max-age', async () => {
    const memory = memoryEdge();
    await serveVia(memory, LATEST, fixtureLedger);
    await memory.settled();
    memory.advance(FRESH_MS - 1);

    const { ledger, reads } = counting();
    const response = await serveVia(memory, LATEST, ledger);

    assert.equal(reads(), 0);
    assert.equal(memory.background(), 1);
    assert.equal(response?.status, 302);
    assert.equal(
      response?.headers.get('Location'),
      `${GITHUB}/lit-ui-router%401.10.0`,
    );
    assert.equal(response?.headers.get('Cache-Control'), 'public, max-age=60');
    assert.equal(response?.headers.get('X-Edge-Client-Cache-Control'), null);
  });

  it('answers a stale hit at once and refreshes it once behind the response', async () => {
    const memory = memoryEdge();
    await serveVia(memory, LATEST, fixtureLedger);
    await memory.settled();
    memory.advance(FRESH_MS);

    const { ledger, reads } = counting(latestAt('1.2.0'));
    const response = await serveVia(memory, LATEST, ledger);

    assert.equal(
      response?.headers.get('Location'),
      `${GITHUB}/lit-ui-router%401.10.0`,
    );
    assert.equal(memory.background(), 2);

    await memory.settled();

    assert.equal(reads(), 1);
    assert.equal(storedAt(memory), String(memory.edge.now()));

    const next = await serveVia(memory, LATEST, ledger);

    assert.equal(
      next?.headers.get('Location'),
      `${GITHUB}/lit-ui-router%401.2.0`,
    );
    assert.equal(reads(), 1);
  });

  it('looks an entry past the day up before answering', async () => {
    const memory = memoryEdge();
    await serveVia(memory, LATEST, fixtureLedger);
    await memory.settled();
    memory.advance(KEEP_MS);

    const { ledger, reads } = counting(latestAt('1.2.0'));
    const response = await serveVia(memory, LATEST, ledger);

    assert.equal(reads(), 1);
    assert.equal(
      response?.headers.get('Location'),
      `${GITHUB}/lit-ui-router%401.2.0`,
    );
  });

  it('keeps the stale entry when its refresh fails', async () => {
    const memory = memoryEdge();
    await serveVia(memory, LATEST, fixtureLedger);
    await memory.settled();
    const before = storedAt(memory);
    memory.advance(FRESH_MS);

    const response = await serveVia(memory, LATEST, DOWN);
    await memory.settled();

    assert.equal(response?.status, 302);
    assert.equal(storedAt(memory), before);
    assert.deepEqual(memory.calls, [
      `match GET ${KEY}`,
      `put GET ${KEY}`,
      `match GET ${KEY}`,
    ]);
  });

  it('shares one entry across a trailing slash, a fragment and HEAD', async () => {
    const memory = memoryEdge();
    await serveVia(memory, `${LATEST}/`, fixtureLedger);
    await memory.settled();

    const { ledger, reads } = counting();

    const response = await serveVia(memory, `${LATEST}#top`, ledger, {
      method: 'HEAD',
    });

    assert.equal(reads(), 0);
    assert.equal(response?.status, 302);
    assert.equal(response?.body, null);
    assert.deepEqual([...memory.entries.keys()], [`${ORIGIN}${LATEST}`]);
  });

  it('keys on the search, which the fallback location keeps', async () => {
    const memory = memoryEdge();
    await serveVia(memory, LATEST, fixtureLedger);
    await serveVia(memory, `${LATEST}?ref=badge`, fixtureLedger);
    await memory.settled();

    assert.deepEqual(
      [...memory.entries.keys()],
      [`${ORIGIN}${LATEST}`, `${ORIGIN}${LATEST}?ref=badge`],
    );
  });

  it('keeps no 404 and no 503', async () => {
    const memory = memoryEdge();

    const missing = await serveVia(
      memory,
      '/gh/releases/ui-router-signals/latest',
      fixtureLedger,
    );

    const down = await serveVia(memory, LATEST, DOWN);
    await memory.settled();

    assert.equal(missing?.status, 404);
    assert.equal(down?.status, 503);
    assert.equal(memory.entries.size, 0);
  });

  it('leaves the /releases pages and redirects uncached', async () => {
    const memory = memoryEdge();
    await serveVia(memory, '/releases/lit-ui-router/', fixtureLedger);
    await serveVia(memory, '/releases/lit-ui-router/latest', fixtureLedger);
    await serveVia(memory, '/releases/lit-ui-router/next', fixtureLedger);
    await memory.settled();

    assert.deepEqual(memory.calls, []);
  });
});

describe('the /releases pages', () => {
  const page = async (path: string, ledger = fixtureLedger) =>
    parseHtml((await (await serve(path, undefined, ledger))?.text()) ?? '');

  const hrefOf = (container: HTMLElement, name: string) =>
    getByRole(container, 'link', { name }).getAttribute('href');

  it('lists every package with its latest release', async () => {
    const doc = await page('/releases/');

    for (const { name } of await fixtureLedger.packages())
      assert.equal(hrefOf(doc.body, name), `/releases/${name}/`);
    assert.equal(
      hrefOf(doc.body, 'lit-ui-router@1.10.0'),
      '/releases/lit-ui-router/1.10.0/',
    );
    assert.equal(doc.title, 'Releases | Lit UI Router');
    // A meta element has no role.
    assert.equal(doc.querySelector('meta[name="robots"]'), null);
  });

  it('says what the index lists, in words a reader has met', async () => {
    const doc = await page('/releases/');

    getByText(
      getByRole(doc.body, 'main'),
      "The ten most recent stable releases, then the latest stable release of each package, grouped by role. Each package's releases page lists every version, with notes for each stable release.",
    );
  });

  describe('the header', () => {
    const siteLinks = (doc: Document) =>
      within(getByRole(doc.body, 'navigation', { name: 'Site' })).getAllByRole(
        'link',
      );

    it("links the docs navigation's destinations, in its order, then GitHub", async () => {
      // The menu that lists the releases is spread out; any other is its first page.
      const destinations = NAV.flatMap((entry) => {
        if (!('items' in entry)) return [[entry.text, entry.link]];

        return entry.items.some(({ link }) => link === '/releases/')
          ? entry.items.map(({ text, link }) => [text, link])
          : [[entry.text, entry.items[0]?.link]];
      });

      for (const path of [
        '/releases/',
        '/releases/lit-ui-router/',
        '/releases/lit-ui-router/1.10.0/',
        '/releases/no-such-package/',
      ]) {
        const doc = await page(path);

        assert.deepEqual(
          siteLinks(doc).map((link) => [
            link.textContent,
            link.getAttribute('href'),
          ]),
          [...destinations, ['GitHub', REPOSITORY]],
          path,
        );
        assert.equal(
          hrefOf(getByRole(doc.body, 'banner'), 'Lit UI Router'),
          '/',
        );
      }
    });

    it('marks Releases as the current page on the index and as the current section below it', async () => {
      const current = async (path: string, ledger = fixtureLedger) =>
        siteLinks(await page(path, ledger))
          .filter((link) => link.hasAttribute('aria-current'))
          .map((link) => [link.textContent, link.getAttribute('aria-current')]);

      assert.deepEqual(await current('/releases/'), [['Releases', 'page']]);
      assert.deepEqual(await current('/releases/lit-ui-router/'), [
        ['Releases', 'true'],
      ]);
      assert.deepEqual(await current('/releases/lit-ui-router/1.10.0/'), [
        ['Releases', 'true'],
      ]);
      assert.deepEqual(await current('/releases/no-such-package/'), [
        ['Releases', 'true'],
      ]);
      // The index's url, answering as the unavailable page.
      assert.deepEqual(await current('/releases/', DOWN), [
        ['Releases', 'true'],
      ]);
    });
  });

  describe('the footer', () => {
    const PATHS = [
      '/releases/',
      '/releases/lit-ui-router/',
      '/releases/lit-ui-router/1.10.0/',
      '/releases/no-such-package/',
    ];

    const footerOf = (doc: Document) => getByRole(doc.body, 'contentinfo');

    const barLinks = (doc: Document) =>
      within(
        within(footerOf(doc)).getByRole('navigation', { name: 'Footer' }),
      ).getAllByRole('link');

    it("is the page's one contentinfo landmark, with the site's name", async () => {
      for (const path of PATHS) {
        const doc = await page(path);

        assert.equal(getAllByRole(doc.body, 'contentinfo').length, 1, path);
        within(footerOf(doc)).getByText('Lit UI Router');
      }
    });

    it('links its mark and name home as one link, as the header logo does', async () => {
      for (const path of PATHS) {
        const doc = await page(path);

        const brand = within(footerOf(doc)).getByRole('link', {
          name: 'Lit UI Router',
        });

        assert.equal(brand.getAttribute('href'), '/', path);
        assert.equal(
          brand.getAttribute('href'),
          hrefOf(getByRole(doc.body, 'banner'), 'Lit UI Router'),
        );
        assert.equal(brand.hasAttribute('aria-current'), false);
        assert.equal(
          brand.querySelector('svg')?.getAttribute('aria-hidden'),
          'true',
        );
        assert.equal(brand.querySelectorAll('a').length, 0);
      }
    });

    it("lists the docs footer bar's links, in its order", async () => {
      for (const path of PATHS) {
        assert.deepEqual(
          barLinks(await page(path)).map((link) => [
            link.textContent,
            link.getAttribute('href'),
          ]),
          FOOTER_BAR.map(({ text, link }) => [text, link]),
          path,
        );
      }
    });

    it('opens another site in a new tab, as the docs footer does', async () => {
      const doc = await page('/releases/');

      for (const link of within(footerOf(doc)).getAllByRole('link')) {
        const external = !link.getAttribute('href')?.startsWith('/');

        assert.equal(
          link.getAttribute('target'),
          external ? '_blank' : null,
          link.textContent,
        );
        assert.equal(link.getAttribute('rel'), external ? 'noopener' : null);
      }
    });

    it('marks Releases as the header does: the current page on the index, the current section below it', async () => {
      const current = async (path: string, ledger = fixtureLedger) =>
        barLinks(await page(path, ledger))
          .filter((link) => link.hasAttribute('aria-current'))
          .map((link) => [link.textContent, link.getAttribute('aria-current')]);

      assert.deepEqual(await current('/releases/'), [['Releases', 'page']]);
      assert.deepEqual(await current('/releases/lit-ui-router/'), [
        ['Releases', 'true'],
      ]);
      assert.deepEqual(await current('/releases/lit-ui-router/1.10.0/'), [
        ['Releases', 'true'],
      ]);
      assert.deepEqual(await current('/releases/', DOWN), [
        ['Releases', 'true'],
      ]);
      // A page after another form's: each form of the footer is rendered once and kept.
      assert.deepEqual(await current('/releases/'), [['Releases', 'page']]);
    });

    it("says what the site is and names LICENSE's copyright line", async () => {
      const footer = within(footerOf(await page('/releases/')));

      for (const [name, href] of [
        ['UI-Router', FOOTER_REFERENCES.uiRouter],
        ['Lit', FOOTER_REFERENCES.lit],
        ['MIT License', FOOTER_REFERENCES.license],
      ] as const)
        assert.equal(
          footer.getByRole('link', { name }).getAttribute('href'),
          href,
        );

      footer.getByText(
        (_, element) =>
          element?.tagName === 'P' &&
          element.textContent === 'UI-Router for Lit web components.',
      );
      footer.getByText(
        (_, element) =>
          element?.tagName === 'P' &&
          element.textContent ===
            `MIT License \u00b7 Copyright \u00a9 ${COPYRIGHT}.`,
      );
    });

    it('draws the flames mark as a decorative inline svg', async () => {
      const mark = footerOf(await page('/releases/')).querySelector('svg');

      assert.equal(mark?.getAttribute('viewBox'), FLAMES_MARK.viewBox);
      assert.equal(mark?.getAttribute('aria-hidden'), 'true');
      assert.equal(
        mark?.querySelector('path')?.getAttribute('d'),
        FLAMES_MARK.path,
      );
      assert.equal(
        mark?.querySelector('path')?.getAttribute('fill'),
        'currentColor',
      );
    });

    it('leaves where the pages are read from to the end of main', async () => {
      for (const path of PATHS) {
        const doc = await page(path);

        const note = within(getByRole(doc.body, 'main')).getByText(
          /^Read from the/,
        );

        assert.equal(
          hrefOf(note, 'release ledger'),
          '/site/#the-release-ledger',
        );
        assert.equal(hrefOf(note, 'GitHub'), `${REPOSITORY}/releases`);
        assert.equal(note.nextElementSibling, null, path);
        assert.equal(within(footerOf(doc)).queryByText(/^Read from the/), null);
      }
    });
  });

  it('groups the packages by role, in catalog order, unknown ones last', async () => {
    const [lit, server] = await fixtureLedger.packages();
    assert.ok(lit && server);

    const ledger: LedgerReader = {
      ...fixtureLedger,
      packages: () =>
        Promise.resolve([
          { name: 'a-new-package', latest: null },
          lit,
          { name: 'lit-ui-router-signals', latest: null },
          server,
          { name: 'ui-router-signals', latest: null },
        ]),
    };

    const doc = parseHtml(
      (await (await serve('/releases/', undefined, ledger))?.text()) ?? '',
    );

    const groups = getAllByRole(doc.body, 'heading', { level: 2 }).map(
      (heading) => heading.textContent,
    );

    assert.deepEqual(groups, [
      'Recent releases',
      'Renderer',
      'Reactivity',
      'Server',
      'Other',
    ]);

    const packagesIn = (group: string) =>
      getAllByRole(
        getByRole(doc.body, 'table', { name: group }),
        'rowheader',
      ).map((cell) => cell.textContent?.trim());

    assert.deepEqual(packagesIn('Renderer'), ['lit-ui-router']);
    assert.deepEqual(packagesIn('Reactivity'), [
      'ui-router-signals',
      'lit-ui-router-signals',
    ]);
    assert.deepEqual(packagesIn('Server'), ['ui-router-server']);
    assert.deepEqual(packagesIn('Other'), ['a-new-package']);
    assert.equal(hrefOf(doc.body, 'a-new-package'), '/releases/a-new-package/');
  });

  describe('the recent releases', () => {
    const [released] = FIXTURE_ROWS;
    assert.ok(released);

    const at = (day: number) =>
      `2026-03-${String(day).padStart(2, '0')}T12:00:00.000Z`;

    // Newest first, as the ledger answers; the versions deliberately not in semver order.
    const RECENT = [
      { ...released, name: 'ui-router-server', version: '0.3.0' },
      { ...released, name: 'lit-ui-router', version: '1.9.0' },
      { ...released, name: 'lit-ui-router', version: '1.10.0' },
    ].map((row, index) => ({ ...row, npm_published_at: at(20 - index) }));

    const recording = (rows = RECENT) => {
      const asked: number[] = [];

      const ledger: LedgerReader = {
        ...fixtureLedger,
        recent: (limit) => {
          asked.push(limit);

          return Promise.resolve(rows.slice(0, limit));
        },
      };

      return { ledger, asked };
    };

    const recentIn = (doc: Document) =>
      getByRole(doc.body, 'region', { name: 'Recent releases' });

    it('lists them above the packages under their own heading, as the ledger orders them, each linking its version page', async () => {
      const { ledger, asked } = recording();
      const doc = await page('/releases/', ledger);
      const region = recentIn(doc);

      assert.deepEqual(asked, [10]);
      assert.deepEqual(
        getAllByRole(region, 'link').map((link) => [
          link.textContent?.replaceAll(/\s+/g, ' ').trim(),
          link.getAttribute('href'),
        ]),
        [
          ['ui-router-server 0.3.0', '/releases/ui-router-server/0.3.0/'],
          ['lit-ui-router 1.9.0', '/releases/lit-ui-router/1.9.0/'],
          ['lit-ui-router 1.10.0', '/releases/lit-ui-router/1.10.0/'],
        ],
      );
      assert.deepEqual(
        getAllByRole(region, 'time').map((time) => [
          time.getAttribute('datetime'),
          time.textContent,
        ]),
        [
          [at(20), 'Mar 20, 2026'],
          [at(19), 'Mar 19, 2026'],
          [at(18), 'Mar 18, 2026'],
        ],
      );
      assert.equal(getAllByRole(region, 'listitem').length, 3);

      const [first] = getAllByRole(doc.body, 'heading', { level: 2 });
      assert.equal(first?.textContent, 'Recent releases');
    });

    it('leaves out a prerelease the ledger answers with', async () => {
      const { ledger } = recording([
        { ...released, version: '2.0.0-rc.0', npm_published_at: at(21) },
        ...RECENT,
      ]);

      const region = recentIn(await page('/releases/', ledger));

      assert.equal(queryByRole(region, 'link', { name: /rc/ }), null);
      assert.equal(getAllByRole(region, 'listitem').length, 3);
    });

    it('renders the page without the list while the ledger cannot list them', async () => {
      const ledger: LedgerReader = {
        ...fixtureLedger,
        recent: () => Promise.reject(new Error('no such method')),
      };

      const response = await serve('/releases/', undefined, ledger);
      const doc = parseHtml((await response?.text()) ?? '');

      assert.equal(response?.status, 200);
      assert.equal(
        response?.headers.get('Cache-Control'),
        'public, max-age=60',
      );
      assert.equal(
        queryByRole(doc.body, 'heading', { name: 'Recent releases' }),
        null,
      );
      assert.equal(
        hrefOf(doc.body, 'lit-ui-router'),
        '/releases/lit-ui-router/',
      );
    });

    it('renders no heading for a ledger with nothing published', async () => {
      const doc = await page('/releases/', recording([]).ledger);

      assert.equal(
        queryByRole(doc.body, 'heading', { name: 'Recent releases' }),
        null,
      );
    });

    it('reads them for the index alone', async () => {
      const { ledger, asked } = recording();

      for (const path of [
        '/releases/lit-ui-router/',
        '/releases/lit-ui-router/1.10.0/',
        '/releases/lit-ui-router/latest',
        '/releases/sitemap.xml',
        '/releases/no-such-package/',
      ])
        await serve(path, undefined, ledger);

      assert.deepEqual(asked, []);
    });

    it("takes its length from the state's param, and renders on its own", async () => {
      const { ledger, asked } = recording();

      const router = installServerLocation(new UIRouterLit(), {
        baseHref: `${RELEASES_MOUNT}/`,
        urlConfig,
      });

      for (const state of releaseStates(
        RELEASES_MOUNT,
        ledger,
        NO_DIFFS,
        fixtureNotes,
      ))
        router.stateRegistry.register(state);

      await router.stateService.go(
        'releases',
        { [RECENT_PARAM]: 2 },
        { location: false },
      );

      const transition = router.globals.successfulTransitions.peekTail();
      assert.ok(transition);

      const fragment = parseHtml(
        await collectResult(
          render(
            RecentReleasesView({
              router,
              transition,
              resolves: {
                recent: transition
                  .injector()
                  .get<LedgerVersion[] | null>('recent'),
              },
            }),
          ),
        ),
      );

      assert.deepEqual(asked, [2]);
      assert.deepEqual(
        getAllByRole(recentIn(fragment), 'link').map((link) =>
          link.getAttribute('href'),
        ),
        ['/releases/ui-router-server/0.3.0/', '/releases/lit-ui-router/1.9.0/'],
      );
      assert.equal(queryByRole(fragment.body, 'heading', { level: 1 }), null);
    });
  });

  it("lists a package's stable versions newest first, notes inline where its changelog has a section", async () => {
    const doc = await page('/releases/lit-ui-router/');
    const main = getByRole(doc.body, 'main');

    assert.deepEqual(
      getAllByRole(main, 'link', {
        name: /^(lit-ui-router@|Release page)/,
      }).map((link) => link.getAttribute('href')),
      ['1.10.0', '1.9.0', '1.2.0'].map(
        (version) => `/releases/lit-ui-router/${version}/`,
      ),
    );
    assert.deepEqual(
      getAllByRole(main, 'article').map((article) => [
        within(article).getByRole('heading', { level: 3 }).id,
        article.getAttribute('aria-labelledby'),
      ]),
      [
        ['v1.10.0', 'v1.10.0'],
        ['v1.2.0', 'v1.2.0'],
      ],
    );

    const release = getByRole(main, 'article', { name: '1.10.0' });

    // The notes' own headings sit a level below the version's.
    within(release).getByRole('heading', { level: 4, name: 'Features' });
    within(release).getByRole('group');
    assert.equal(
      hrefOf(release, 'Diff from 1.9.0 to 1.10.0'),
      `${DIFFS}/lit-ui-router%401.9.0...lit-ui-router%401.10.0`,
    );

    // A body that links its own release page keeps the only copy of that line.
    const linked = getByRole(main, 'article', { name: '1.2.0' });

    assert.deepEqual(
      within(linked)
        .getAllByRole('link')
        .map((link) => link.textContent),
      ['Release page'],
    );
  });

  it('keeps a version with no section, a prerelease among them, to one line', async () => {
    const doc = await page('/releases/lit-ui-router/?prereleases=show');
    const main = getByRole(doc.body, 'main');

    const lines = getAllByRole(main, 'listitem').filter(
      (item) => queryByRole(item, 'link', { name: /^lit-ui-router@/ }) !== null,
    );

    assert.deepEqual(
      lines.map((item) => within(item).getAllByRole('link')[0]?.textContent),
      ['lit-ui-router@1.11.0-rc.0', 'lit-ui-router@1.9.0'],
    );
    assert.ok(within(lines[0] ?? main).getByText('prerelease'));
    assert.equal(queryByRole(lines[1] ?? main, 'heading'), null);
    assert.deepEqual(
      lines.map(({ id }) => id),
      ['v1.11.0-rc.0', 'v1.9.0'],
    );
  });

  it('leaves out a section the ledger does not list yet', async () => {
    const doc = await page('/releases/lit-ui-router/');

    assert.equal(queryByRole(doc.body, 'heading', { name: '1.12.0' }), null);
    assert.equal(queryByText(doc.body, 'Not released yet.'), null);
  });

  for (const [view, path, lines] of [
    ['default', '/releases/lit-ui-router/', ['1.10', '1.9', '1.2']],
    [
      'revealed',
      '/releases/lit-ui-router/?prereleases=show',
      ['1.11', '1.10', '1.9', '1.2'],
    ],
  ] as const)
    it(`outlines the ${view} view's minor lines in a nav that needs no script, each anchor unique`, async () => {
      const doc = await page(path);
      const outline = getByRole(doc.body, 'navigation', { name: 'Versions' });

      const targets = within(outline)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href'));

      assert.deepEqual(
        targets,
        lines.map((line) => `#line-${line}`),
      );
      assert.deepEqual(
        getAllByRole(getByRole(doc.body, 'main'), 'region').map(
          (region) => getByRole(region, 'heading', { level: 2 }).textContent,
        ),
        lines,
      );

      // An id has no role; the anchors must be unique for the outline to land.
      const ids = [...doc.querySelectorAll('[id]')].map(({ id }) => id);

      assert.equal(new Set(ids).size, ids.length);

      for (const target of targets)
        assert.ok(ids.includes(target?.slice(1) ?? ''));
    });

  it('hides prereleases by default, counts them and links the view that shows them', async () => {
    const doc = await page('/releases/lit-ui-router/');
    const main = getByRole(doc.body, 'main');

    assert.equal(queryByRole(main, 'link', { name: /-rc\./ }), null);
    getByText(main, /^1 prerelease hidden\./);
    assert.equal(
      hrefOf(main, 'Show prereleases'),
      '/releases/lit-ui-router/?prereleases=show',
    );
    assert.equal(queryByRole(main, 'link', { name: 'Hide prereleases' }), null);
    // A meta element has no role.
    assert.equal(doc.querySelector('meta[name="robots"]'), null);
  });

  it('shows prereleases in their minor line when the url asks, off the index', async () => {
    const doc = await page('/releases/lit-ui-router/?prereleases=show');
    const main = getByRole(doc.body, 'main');
    const line = getByRole(main, 'region', { name: '1.11' });

    assert.equal(
      hrefOf(line, 'lit-ui-router@1.11.0-rc.0'),
      '/releases/lit-ui-router/1.11.0-rc.0/',
    );
    getByText(main, /^Showing 1 prerelease\./);
    assert.equal(hrefOf(main, 'Hide prereleases'), '/releases/lit-ui-router/');
    assert.equal(queryByRole(main, 'link', { name: 'Show prereleases' }), null);
    assert.equal(
      getByRole(main, 'form', { name: 'Compare two versions' }).getAttribute(
        'action',
      ),
      '/releases/lit-ui-router/diff',
    );
    assert.equal(
      doc.querySelector('meta[name="robots"]')?.getAttribute('content'),
      'noindex',
    );
  });

  it('reads an unknown view as the default, off the index', async () => {
    const response = await serve('/releases/lit-ui-router/?prereleases=all');
    const doc = parseHtml((await response?.text()) ?? '');
    const main = getByRole(doc.body, 'main');

    assert.equal(response?.status, 200);
    assert.equal(queryByRole(main, 'region', { name: '1.11' }), null);
    assert.equal(
      hrefOf(main, 'Show prereleases'),
      '/releases/lit-ui-router/?prereleases=show',
    );
    assert.equal(
      doc.querySelector('meta[name="robots"]')?.getAttribute('content'),
      'noindex',
    );
  });

  it('keeps a version page that carries the view off the index, with clean neighbour links', async () => {
    const response = await serve(
      '/releases/lit-ui-router/1.10.0/?prereleases=show',
    );

    const doc = parseHtml((await response?.text()) ?? '');

    assert.equal(response?.status, 200);
    assert.equal(
      doc.querySelector('meta[name="robots"]')?.getAttribute('content'),
      'noindex',
    );

    const hrefs = [
      ...doc.querySelectorAll('link[rel="prev"], link[rel="next"]'),
      ...getByRole(doc.body, 'navigation', {
        name: 'Previous and next versions',
      }).querySelectorAll('a'),
    ].map((link) => link.getAttribute('href') ?? '');

    assert.equal(hrefs.length, 4);

    for (const href of hrefs) assert.ok(!href.includes('?'), href);
  });

  it('keeps the view across the trailing-slash redirect', async () => {
    const response = await serve('/releases/lit-ui-router?prereleases=show');

    assert.equal(response?.status, 308);
    assert.equal(
      response?.headers.get('Location'),
      '/releases/lit-ui-router/?prereleases=show',
    );
  });

  const ledgerOf = (
    name: string,
    versions: readonly string[],
  ): LedgerReader => {
    const [base] = FIXTURE_ROWS;
    assert.ok(base);

    return {
      ...fixtureLedger,
      versions: (pkg) =>
        Promise.resolve(
          pkg === name
            ? versions.map((version) => ({ ...base, name, version }))
            : [],
        ),
    };
  };

  it('groups a 0.x package by its minor', async () => {
    const ledger = ledgerOf('ui-router-server', [
      '0.1.0',
      '0.2.0',
      '0.2.1',
      '0.3.0-rc.0',
      '0.3.0',
    ]);

    const main = getByRole(
      (await page('/releases/ui-router-server/', ledger)).body,
      'main',
    );

    assert.deepEqual(
      getAllByRole(main, 'region').map((region) => [
        getByRole(region, 'heading', { level: 2 }).id,
        getAllByRole(region, 'listitem').map(({ id }) => id),
      ]),
      [
        ['line-0.3', ['v0.3.0']],
        ['line-0.2', ['v0.2.1', 'v0.2.0']],
        ['line-0.1', ['v0.1.0']],
      ],
    );
    getByText(main, /^1 prerelease hidden\./);
  });

  it('lists no line for a package with only prereleases until they are shown', async () => {
    const ledger = ledgerOf('ui-router-server', ['0.1.0-rc.0', '0.1.0-rc.1']);

    const hidden = await page('/releases/ui-router-server/', ledger);

    const shown = await page(
      '/releases/ui-router-server/?prereleases=show',
      ledger,
    );

    assert.equal(queryByRole(hidden.body, 'region'), null);
    getByText(hidden.body, /^2 prereleases hidden\./);
    assert.deepEqual(
      getAllByRole(
        getByRole(shown.body, 'region', { name: '0.1' }),
        'listitem',
      ).map(({ id }) => id),
      ['v0.1.0-rc.1', 'v0.1.0-rc.0'],
    );
  });

  it('lists a package with no notes without an outline', async () => {
    const doc = await page('/releases/ui-router-server/');

    assert.equal(
      queryByRole(doc.body, 'navigation', { name: 'Versions' }),
      null,
    );
    assert.equal(queryByRole(doc.body, 'article'), null);
    assert.equal(
      hrefOf(doc.body, 'ui-router-server@0.3.0'),
      '/releases/ui-router-server/0.3.0/',
    );
  });

  it('picks a diff with a form that needs no script', async () => {
    const doc = await page('/releases/lit-ui-router/');
    const form = getByRole(doc.body, 'form', { name: 'Compare two versions' });

    assert.equal(form.getAttribute('method'), 'get');
    assert.equal(form.getAttribute('action'), '/releases/lit-ui-router/diff');
    assert.deepEqual(
      getAllByRole(form, 'combobox').map((select) =>
        select.getAttribute('name'),
      ),
      ['from', 'to'],
    );

    // happy-dom's parsed selectedness leaks across selects, so read the served `selected` attribute.
    const picked = (name: string) =>
      within(getByRole(form, 'combobox', { name }))
        .getAllByRole('option')
        .filter((option) => option.hasAttribute('selected'))
        .map((option) => option.getAttribute('value'));

    assert.deepEqual(picked('From'), ['1.9.0']);
    assert.deepEqual(picked('To'), ['1.10.0']);

    for (const name of ['From', 'To'])
      assert.equal(
        within(getByRole(form, 'combobox', { name })).getAllByRole('option')
          .length,
        4,
      );
    getByRole(form, 'button', { name: 'Compare (opens in a new tab)' });
    assert.equal(form.getAttribute('target'), '_blank');
    assert.equal(form.getAttribute('rel'), 'noopener');

    const via = getByRole(form, 'group', { name: 'Diff' });

    assert.deepEqual(
      getAllByRole(via, 'radio').map((radio) => [
        radio.getAttribute('name'),
        radio.getAttribute('value'),
      ]),
      [
        ['via', 'files'],
        ['via', 'diffshub'],
      ],
    );
    getByRole(via, 'radio', { name: 'Published files', checked: true });
    getByRole(via, 'radio', { name: 'Git source on DiffsHub', checked: false });
  });

  it('offers no diff form for a package with one version', async () => {
    const doc = await page('/releases/ui-router-server/');

    assert.equal(queryByRole(doc.body, 'form'), null);
  });

  it("shows one version's facts and links out", async () => {
    const doc = await page('/releases/lit-ui-router/1.9.0/');

    getByRole(doc.body, 'heading', { level: 1, name: 'lit-ui-router@1.9.0' });
    // A term takes no accessible name from its content, so its text finds it.
    assert.equal(
      getByText(doc.body, 'Deprecated', { selector: 'dt' }).nextElementSibling
        ?.textContent,
      'use 2.0',
    );
    assert.equal(
      hrefOf(doc.body, 'lit-ui-router@1.9.0'),
      'https://github.com/simshanith/lit-ui-router/tree/lit-ui-router%401.9.0',
    );
    // A definition takes no accessible name from its content, so its text finds it.
    const diff = getByText(doc.body, 'on DiffsHub', { selector: 'dd' });
    assert.equal(
      hrefOf(diff, 'Diff from 1.2.0 to 1.9.0'),
      `${DIFFS}/lit-ui-router%401.2.0...lit-ui-router%401.9.0`,
    );

    // A definition takes no accessible name from its content, so its term finds it.
    const files = getByText(doc.body, 'Published files', {
      selector: 'dt',
    }).nextElementSibling;

    assert.ok(files);
    assert.equal(
      // SAFETY: a dt's sibling in a parsed page is an HTML element.
      hrefOf(files as HTMLElement, 'Diff from 1.2.0 to 1.9.0'),
      `${FILES}/1.2.0...1.9.0/`,
    );
  });

  // A term takes no accessible name from its content, so its text finds it and its definition.
  const factOf = (doc: Document, term: string) =>
    getByText(doc.body, term, { selector: 'dt' }).nextElementSibling;

  it('keeps the integrity hash beside a deprecation message', async () => {
    const doc = await page('/releases/lit-ui-router/1.9.0/');
    const row = FIXTURE_ROWS.find(({ version }) => version === '1.9.0');

    assert.equal(factOf(doc, 'Deprecated')?.textContent, 'use 2.0');
    assert.equal(factOf(doc, 'Integrity')?.textContent, row?.npm_integrity);
  });

  it('links the run that published a version, at its attempt', async () => {
    const doc = await page('/releases/lit-ui-router/1.10.0/');
    const { run } = FIXTURE_RUN;

    assert.equal(
      hrefOf(doc.body, `publish-npm.yml run ${run.run_id}`),
      `https://github.com/simshanith/lit-ui-router/actions/runs/${run.run_id}/attempts/1`,
    );
    assert.equal(
      factOf(doc, 'Published by')?.textContent?.trim(),
      `publish-npm.yml run ${run.run_id}`,
    );
  });

  it('names a later attempt beside the run link', async () => {
    const doc = await page('/releases/lit-ui-router/1.10.0/', {
      ...fixtureLedger,
      publishRun: () => Promise.resolve({ ...FIXTURE_RUN.run, run_attempt: 3 }),
    });

    const fact = factOf(doc, 'Published by');

    assert.match(fact?.textContent ?? '', /, attempt 3\s*$/);
    assert.equal(
      // SAFETY: a dt's sibling in a parsed page is an HTML element.
      hrefOf(
        fact as HTMLElement,
        `publish-npm.yml run ${FIXTURE_RUN.run.run_id}`,
      ),
      `https://github.com/simshanith/lit-ui-router/actions/runs/${FIXTURE_RUN.run.run_id}/attempts/3`,
    );
  });

  const noRunFact = (doc: Document) => {
    assert.equal(
      queryByText(doc.body, 'Published by', { selector: 'dt' }),
      null,
    );
    assert.equal(queryByRole(doc.body, 'link', { name: /\brun\b/ }), null);
    // The rest of the page is the page as it was.
    assert.ok(factOf(doc, 'Integrity')?.textContent);
  };

  it('shows no run link or placeholder for a version no run claimed', async () => {
    noRunFact(await page('/releases/lit-ui-router/1.2.0/'));
  });

  const withRun = (publishRun: LedgerReader['publishRun']): LedgerReader => ({
    ...fixtureLedger,
    publishRun,
  });

  it('renders the page without a run link when the ledger lacks the method or fails the read', async (t) => {
    t.mock.method(console, 'warn', () => {});

    const { publishRun: _absent, ...older } = fixtureLedger;

    noRunFact(await page('/releases/lit-ui-router/1.10.0/', older));
    noRunFact(
      await page(
        '/releases/lit-ui-router/1.10.0/',
        withRun(() => Promise.reject(new Error('no such method'))),
      ),
    );
  });

  it('links no run outside this repository or with an id that is not one', async () => {
    for (const forged of [
      { repository: 'someone/else' },
      { run_id: '1/../../x' },
      { run_attempt: 0 },
    ]) {
      noRunFact(
        await page(
          '/releases/lit-ui-router/1.10.0/',
          withRun(() => Promise.resolve({ ...FIXTURE_RUN.run, ...forged })),
        ),
      );
    }
  });

  it("shows a version's notes above its facts when its changelog has a section", async () => {
    const doc = await page('/releases/lit-ui-router/1.10.0/');
    const main = getByRole(doc.body, 'main');

    const notes = getByRole(main, 'heading', {
      level: 2,
      name: 'Release notes',
    });

    within(main).getByRole('heading', { level: 3, name: 'Features' });
    getByRole(main, 'group');

    const github = getByText(main, 'GitHub release', { selector: 'dt' });

    assert.ok(
      notes.compareDocumentPosition(github) & notes.DOCUMENT_POSITION_FOLLOWING,
    );
    assert.equal(queryByText(main, 'Release notes', { selector: 'dt' }), null);
    assert.equal(
      hrefOf(main, 'GitHub release for lit-ui-router@1.10.0'),
      'https://github.com/simshanith/lit-ui-router/releases/tag/lit-ui-router%401.10.0',
    );
  });

  it('links the GitHub release as before for a version with no section', async () => {
    const response = await serveReleases(
      new Request(`${ORIGIN}/releases/lit-ui-router/1.10.0/`),
      fixtureLedger,
      NO_DIFFS,
      () => Promise.resolve({}),
    );

    const main = getByRole(
      parseHtml((await response?.text()) ?? '').body,
      'main',
    );

    assert.equal(queryByRole(main, 'heading', { name: 'Release notes' }), null);

    // A definition takes no accessible name from its content, so its term finds it.
    const notes = getByText(main, 'Release notes', {
      selector: 'dt',
    }).nextElementSibling;

    assert.ok(notes);
    assert.equal(
      // SAFETY: a dt's sibling in a parsed page is an HTML element.
      hrefOf(notes as HTMLElement, 'GitHub release for lit-ui-router@1.10.0'),
      'https://github.com/simshanith/lit-ui-router/releases/tag/lit-ui-router%401.10.0',
    );
  });

  // A 0.x minor whose changelog section carries the breaking-change heading, built as the docs build builds it.
  const BREAKING_NOTES = releaseNotes(
    'ui-router-server',
    [
      '# Changelog',
      '',
      '## 0.3.0 (2026-01-02)',
      '',
      '### ⚠ BREAKING CHANGES',
      '',
      '* drop the old option',
      '',
      '### Features',
      '',
      '* add the new one',
    ].join('\n'),
  );

  const breakingPage = async (path: string, ledger = fixtureLedger) => {
    const response = await serveReleases(
      new Request(`${ORIGIN}${path}`),
      ledger,
      NO_DIFFS,
      (name) =>
        Promise.resolve(name === 'ui-router-server' ? BREAKING_NOTES : {}),
    );

    return parseHtml((await response?.text()) ?? '');
  };

  it('marks a 0.x minor with a breaking change beside its version on the package page, linking the heading', async () => {
    const doc = await breakingPage('/releases/ui-router-server/');

    const release = getByRole(doc.body, 'article', {
      name: '0.3.0 Breaking changes',
    });

    const mark = within(release).getByRole('link', {
      name: 'Breaking changes',
    });

    const target = doc.getElementById(
      (mark.getAttribute('href') ?? '').slice(1),
    );

    assert.ok(target && release.contains(target));
    assert.equal(target.textContent, '⚠ BREAKING CHANGES');
    assert.equal(
      within(release).getByRole('heading', {
        level: 4,
        name: target.textContent,
      }),
      target,
    );
  });

  it('marks it under the heading of its version page, linking the heading', async () => {
    const doc = await breakingPage('/releases/ui-router-server/0.3.0/');
    const main = getByRole(doc.body, 'main');

    const notice = getAllByRole(main, 'note').find((note) =>
      /^\s*Breaking\b/.test(note.textContent),
    );

    assert.ok(notice);
    assert.equal(
      getByRole(main, 'heading', { level: 3, name: '⚠ BREAKING CHANGES' }).id,
      hrefOf(notice, 'breaking changes')?.slice(1),
    );
  });

  it('leaves a version without a breaking change, or without a section, unmarked', async () => {
    for (const path of [
      '/releases/lit-ui-router/',
      '/releases/lit-ui-router/?prereleases=show',
      '/releases/lit-ui-router/1.10.0/',
      '/releases/lit-ui-router/1.9.0/',
    ]) {
      const main = getByRole((await page(path)).body, 'main');

      assert.equal(queryByText(main, /breaking/i), null, path);
    }

    // The same package and version, its changelog without the section.
    const bare = getByRole(
      (await page('/releases/ui-router-server/0.3.0/')).body,
      'main',
    );

    assert.equal(queryByText(bare, /breaking/i), null);
    assert.equal(queryByRole(bare, 'note'), null);
  });

  it('shows the install command pinned to the exact version, a prerelease included', async () => {
    for (const version of ['1.10.0', '1.11.0-rc.0']) {
      const doc = await page(`/releases/lit-ui-router/${version}/`);

      assert.equal(
        getByText(doc.body, 'Install', { selector: 'dt' }).nextElementSibling
          ?.textContent,
        `npm install lit-ui-router@${version}`,
      );
    }
  });

  it("shows a deprecated version's install command under its deprecation", async () => {
    const doc = await page('/releases/lit-ui-router/1.9.0/');
    const install = getByText(doc.body, 'Install', { selector: 'dt' });

    assert.equal(
      install.previousElementSibling?.previousElementSibling?.textContent,
      'Deprecated',
    );
  });

  it('shows no install command for a version npm lacks', async () => {
    const [base] = FIXTURE_ROWS;
    assert.ok(base);

    const ledger: LedgerReader = {
      ...fixtureLedger,
      versions: () => Promise.resolve([{ ...base, npm_integrity: null }]),
    };

    const doc = await page(`/releases/lit-ui-router/${base.version}/`, ledger);

    getByText(doc.body, 'Not published', { selector: 'dd' });
    assert.equal(queryByText(doc.body, 'Install', { selector: 'dt' }), null);
  });

  it('shows no notes for a prerelease', async () => {
    const doc = await page('/releases/lit-ui-router/1.11.0-rc.0/');

    assert.equal(
      queryByRole(doc.body, 'heading', { name: 'Release notes' }),
      null,
    );
    assert.equal(
      getByText(doc.body, 'Release notes', {
        selector: 'dt',
      }).nextElementSibling?.textContent?.trim(),
      'None recorded',
    );
  });

  const tagLabels = (item: HTMLElement) =>
    within(item)
      .queryAllByText('npm dist-tag')
      .map((label) => label.parentElement?.textContent);

  it('labels each tagged version with its dist-tags', async () => {
    const doc = await page('/releases/lit-ui-router/?prereleases=show');
    const main = getByRole(doc.body, 'main');

    assert.deepEqual(tagLabels(main), [
      'npm dist-tag next',
      'npm dist-tag latest',
    ]);
    assert.deepEqual(
      tagLabels(getByRole(main, 'article', { name: '1.10.0' })),
      ['npm dist-tag latest'],
    );
    assert.deepEqual(
      tagLabels(
        getAllByRole(main, 'listitem').find(
          ({ id }) => id === 'v1.11.0-rc.0',
        ) ?? main,
      ),
      ['npm dist-tag next'],
    );
  });

  it('lists a version with several dist-tags latest first', async () => {
    const doc = await page('/releases/lit-ui-router/', {
      ...fixtureLedger,
      distTags: (name) =>
        Promise.resolve(
          ['stable', 'latest', 'lts'].map((tag) => ({
            name,
            tag,
            version: '1.10.0',
            updated_at: '2026-01-01T00:00:00.000Z',
          })),
        ),
    });

    assert.deepEqual(tagLabels(getByRole(doc.body, 'main')), [
      'npm dist-tag latest',
      'npm dist-tag lts',
      'npm dist-tag stable',
    ]);
  });

  it('renders the package page without labels while the ledger cannot list dist-tags', async () => {
    const response = await serve('/releases/lit-ui-router/', undefined, {
      ...fixtureLedger,
      distTags: () => Promise.reject(new TypeError('no such method')),
    });

    assert.equal(response?.status, 200);

    const main = getByRole(
      parseHtml((await response?.text()) ?? '').body,
      'main',
    );

    getByRole(main, 'article', { name: '1.10.0' });
    assert.deepEqual(tagLabels(main), []);
  });

  it('reads the dist-tags only for the package page and a version page', async () => {
    const reads: string[] = [];

    for (const path of [
      '/releases/',
      '/releases/lit-ui-router/',
      '/releases/lit-ui-router/1.10.0/',
      '/releases/lit-ui-router/next',
      `${FILES}/1.9.0...1.10.0/`,
    ])
      await serve(path, undefined, {
        ...fixtureLedger,
        distTags: (name) => {
          reads.push(name);

          return fixtureLedger.distTags(name);
        },
      });

    assert.deepEqual(reads, ['lit-ui-router', 'lit-ui-router']);
  });

  it('reads notes only for the package, version and compare pages', async () => {
    const reads: string[] = [];

    const counting = (name: string) => {
      reads.push(name);

      return fixtureNotes(name);
    };

    for (const path of [
      '/releases/',
      '/releases/lit-ui-router/',
      '/releases/lit-ui-router/1.10.0/',
      `${FILES}/1.9.0...1.10.0/`,
      '/releases/lit-ui-router/diff?from=1.9.0&to=1.10.0',
      `${FILES}/1.9.0...1.10.0/${LAYOUT}/index.json`,
    ])
      await serveReleases(
        new Request(`${ORIGIN}${path}`),
        fixtureLedger,
        NO_DIFFS,
        counting,
      );

    assert.deepEqual(reads, Array(3).fill('lit-ui-router'));
  });

  it('reads the versions once for a version page and its diff', async () => {
    const reads: string[] = [];

    const ledger: LedgerReader = {
      ...fixtureLedger,
      versions: (name) => {
        reads.push(name);

        return fixtureLedger.versions(name);
      },
    };

    await serve('/releases/lit-ui-router/1.10.0/', {}, ledger);

    assert.deepEqual(reads, ['lit-ui-router']);
  });

  it('links no diff for the first version', async () => {
    const doc = await page('/releases/lit-ui-router/1.2.0/');

    assert.equal(queryByRole(doc.body, 'link', { name: /^Diff from / }), null);
    assert.equal(queryByText(doc.body, 'Diff', { selector: 'dt' }), null);
    assert.equal(
      queryByText(doc.body, 'Published files', { selector: 'dt' }),
      null,
    );
  });

  it('renders the 404 page for a version the ledger lacks', async () => {
    const response = await serve('/releases/lit-ui-router/9.9.9/');

    getByRole(parseHtml((await response?.text()) ?? '').body, 'heading', {
      level: 1,
      name: 'Not found',
    });
  });

  it('links the stylesheet the docs build emits', async () => {
    const doc = await page('/releases/');

    // A link element has no role.
    assert.deepEqual(
      [...doc.querySelectorAll('link[rel="stylesheet"]')].map((link) =>
        link.getAttribute('href'),
      ),
      [STYLESHEET],
    );
    assert.ok(existsSync(join(import.meta.dirname, '../releases', STYLESHEET)));
  });

  it('escapes the head and keeps the body as rendered', async () => {
    const body = '<ui-view defer-hydration><p>a &amp; b</p></ui-view>';

    // A raw `</title>` would end the title early; `<b>` alone parses as title text either way.
    const title = 'a </title><b> & "c"';

    const doc = parseHtml(
      await releaseDocument(body, { title, description: 'd <e> & "f"' }),
    );

    assert.equal(doc.title, `${title} | Lit UI Router`);
    // A meta element has no role.
    assert.equal(
      doc.querySelector('meta[name="description"]')?.getAttribute('content'),
      'd <e> & "f"',
    );
    assert.ok(
      getByRole(doc.body, 'main').firstElementChild?.isEqualNode(
        parseHtml(`<div>${body}</div>`).body.firstElementChild,
      ),
    );
    assert.equal(doc.doctype?.name, 'html');
    assert.equal(doc.documentElement.lang, 'en');
  });

  it('loads the diff script the docs build emits on the diff page alone', async () => {
    const doc = await page(`${FILES}/1.9.0...1.10.0/`);

    // A script has no role.
    assert.deepEqual(
      [...doc.querySelectorAll('script[type="module"]')].map((script) =>
        script.getAttribute('src'),
      ),
      [DIFF_SCRIPT],
    );
    assert.ok(
      existsSync(
        join(
          import.meta.dirname,
          '../releases',
          DIFF_SCRIPT.replace(/\.js$/, '.ts'),
        ),
      ),
    );
  });

  it('ships only the appearance check as client script', async () => {
    const doc = await page('/releases/lit-ui-router/');

    // A script has no role.
    assert.deepEqual(
      [...doc.querySelectorAll('script:not([type="application/json"])')].map(
        (script) =>
          script
            .getAttributeNames()
            .map((name) => `${name}=${script.getAttribute(name)}`),
      ),
      [['id=check-dark-mode']],
    );
  });
});

describe('the version page navigation', () => {
  const page = async (path: string, ledger = fixtureLedger) =>
    parseHtml((await (await serve(path, undefined, ledger))?.text()) ?? '');

  const pagerOf = (doc: Document) =>
    queryByRole(doc.body, 'navigation', { name: 'Previous and next versions' });

  const pagerLinks = (doc: Document) => {
    const pager = pagerOf(doc);
    assert.ok(pager);

    return getAllByRole(pager, 'link').map((link) => [
      link.textContent?.replace(/\s+/g, ' ').trim(),
      link.getAttribute('href'),
    ]);
  };

  // A link element in the head has no role.
  const headLinks = (doc: Document) =>
    [...doc.head.querySelectorAll('link[rel="prev"], link[rel="next"]')].map(
      (link) => [link.getAttribute('rel'), link.getAttribute('href')],
    );

  const notes = (doc: Document) =>
    queryAllByRole(doc.body, 'note').map((note) =>
      note.textContent?.replace(/\s+/g, ' ').trim(),
    );

  // Rows of one package, with no `latest` tag.
  const ledgerOf = (
    name: string,
    versions: readonly string[],
  ): LedgerReader => {
    const [base] = FIXTURE_ROWS;
    assert.ok(base);

    return {
      ...fixtureLedger,
      tagged: () => Promise.resolve(null),
      versions: () =>
        Promise.resolve(
          versions.map((version) => ({ ...base, name, version })),
        ),
    };
  };

  // Rows of a package the catalog lacks.
  const uncataloged = (versions: readonly string[]): LedgerReader =>
    ledgerOf('a-new-package', versions);

  it('links both neighbours of a stable version in the middle, and the latest', async () => {
    const doc = await page('/releases/lit-ui-router/1.9.0/');

    assert.deepEqual(pagerLinks(doc), [
      ['Previous 1.2.0', '/releases/lit-ui-router/1.2.0/'],
      ['Next 1.10.0', '/releases/lit-ui-router/1.10.0/'],
    ]);
    assert.deepEqual(headLinks(doc), [
      ['prev', '/releases/lit-ui-router/1.2.0/'],
      ['next', '/releases/lit-ui-router/1.10.0/'],
    ]);
    assert.deepEqual(notes(doc), [
      'A newer stable version exists. See the latest, 1.10.0.',
    ]);
    assert.equal(
      getByRole(doc.body, 'link', {
        name: 'See the latest, 1.10.0',
      }).getAttribute('href'),
      '/releases/lit-ui-router/latest',
    );
  });

  it('marks no newer stable version on the latest one', async () => {
    const doc = await page('/releases/lit-ui-router/1.10.0/');

    assert.deepEqual(notes(doc), []);
    assert.deepEqual(pagerLinks(doc), [
      ['Previous 1.9.0', '/releases/lit-ui-router/1.9.0/'],
      ['Next 1.11.0-rc.0', '/releases/lit-ui-router/1.11.0-rc.0/'],
    ]);
  });

  it('links only the previous version from the newest, a prerelease it marks', async () => {
    const doc = await page('/releases/lit-ui-router/1.11.0-rc.0/');

    assert.deepEqual(pagerLinks(doc), [
      ['Previous 1.10.0', '/releases/lit-ui-router/1.10.0/'],
    ]);
    assert.deepEqual(headLinks(doc), [
      ['prev', '/releases/lit-ui-router/1.10.0/'],
    ]);
    assert.deepEqual(notes(doc), [
      'prerelease A prerelease, published ahead of a stable release.',
    ]);
    getByRole(doc.body, 'heading', {
      level: 1,
      name: 'lit-ui-router@1.11.0-rc.0',
    });
  });

  it('links only the next version from the oldest', async () => {
    const doc = await page('/releases/lit-ui-router/1.2.0/');

    assert.deepEqual(pagerLinks(doc), [
      ['Next 1.9.0', '/releases/lit-ui-router/1.9.0/'],
    ]);
    assert.deepEqual(headLinks(doc), [
      ['next', '/releases/lit-ui-router/1.9.0/'],
    ]);
  });

  it('renders no pager for a package with one version', async () => {
    const doc = await page('/releases/ui-router-server/0.3.0/');

    assert.equal(pagerOf(doc), null);
    assert.deepEqual(headLinks(doc), []);
  });

  it('marks a canary build, and an older prerelease as outdated', async () => {
    const ledger: LedgerReader = {
      ...fixtureLedger,
      versions: async (name) => {
        const rows = await fixtureLedger.versions(name);
        const [base] = rows;
        assert.ok(base);

        return [...rows, { ...base, version: '1.9.1-canary.0' }];
      },
    };

    const doc = await page('/releases/lit-ui-router/1.9.1-canary.0/', ledger);

    assert.deepEqual(notes(doc), [
      'canary A canary build, published for testing ahead of a release.',
      'A newer stable version exists. See the latest, 1.10.0.',
    ]);
    assert.deepEqual(pagerLinks(doc), [
      ['Previous 1.9.0', '/releases/lit-ui-router/1.9.0/'],
      ['Next 1.10.0', '/releases/lit-ui-router/1.10.0/'],
    ]);
  });

  const docsLinks = (doc: Document) => {
    // A definition takes no accessible name from its content, so its term finds it.
    const docs = getByText(doc.body, 'Docs', {
      selector: 'dt',
    }).nextElementSibling;

    assert.ok(docs);

    // SAFETY: a dt's sibling in a parsed page is an HTML element.
    return getAllByRole(docs as HTMLElement, 'link').map((link) => [
      link.textContent,
      link.getAttribute('href'),
    ]);
  };

  it("links the package's docs page and API reference", async () => {
    const doc = await page('/releases/lit-ui-router/1.9.0/');

    assert.deepEqual(docsLinks(doc), [
      ['Package page', '/packages/lit-ui-router'],
      ['API reference', '/reference/lit-ui-router/'],
    ]);
  });

  it("links a version to its major's docs line, and a later major to today's docs", async () => {
    const ledger = ledgerOf('lit-ui-router-mobx', ['2.0.0', '1.5.1', '1.0.0']);

    for (const version of ['1.5.1', '1.0.0'])
      assert.deepEqual(
        docsLinks(
          await page(`/releases/lit-ui-router-mobx/${version}/`, ledger),
        ),
        [
          ['Package page', '/packages/lit-ui-router-mobx/v1'],
          ['API reference', '/reference/lit-ui-router-mobx/v1/'],
        ],
      );

    assert.deepEqual(
      docsLinks(await page('/releases/lit-ui-router-mobx/2.0.0/', ledger)),
      [
        ['Package page', '/packages/lit-ui-router-mobx'],
        ['API reference', '/reference/lit-ui-router-mobx/'],
      ],
    );
  });

  it('links no docs for a package the catalog lacks', async () => {
    const doc = await page(
      '/releases/a-new-package/0.2.0/',
      uncataloged(['0.2.0', '0.1.0']),
    );

    getByRole(doc.body, 'heading', { level: 1, name: 'a-new-package@0.2.0' });
    assert.equal(queryByText(doc.body, 'Docs', { selector: 'dt' }), null);
    assert.equal(queryByRole(doc.body, 'link', { name: 'Package page' }), null);
    assert.deepEqual(notes(doc), []);
    assert.deepEqual(pagerLinks(doc), [
      ['Previous 0.1.0', '/releases/a-new-package/0.1.0/'],
    ]);
  });

  const hrefOf = (container: HTMLElement, name: string) =>
    getByRole(container, 'link', { name }).getAttribute('href');

  // A paragraph has no accessible name, so its link finds it.
  const sentenceOf = (link: HTMLElement) =>
    link.parentElement?.textContent?.replace(/\s+/g, ' ').trim();

  it("links a package's docs page from its releases page, beside its npm page", async () => {
    const doc = await page('/releases/lit-ui-router/');

    const link = getByRole(getByRole(doc.body, 'main'), 'link', {
      name: 'lit-ui-router package page',
    });

    assert.equal(link.getAttribute('href'), '/packages/lit-ui-router');
    assert.equal(
      sentenceOf(link),
      'Its docs start at the lit-ui-router package page, and its npm page is lit-ui-router on npm.',
    );
  });

  it('links only the npm page from the releases page of a package the catalog lacks', async () => {
    const doc = await page('/releases/a-new-package/', uncataloged(['0.2.0']));
    const main = getByRole(doc.body, 'main');

    getByRole(main, 'heading', { level: 1, name: 'a-new-package' });
    assert.equal(queryByRole(main, 'link', { name: /package page$/i }), null);
    assert.equal(
      sentenceOf(getByRole(main, 'link', { name: 'a-new-package on npm' })),
      'Its npm page is a-new-package on npm.',
    );
  });

  it('links a docs page that exists, for every package the catalog lists', async () => {
    const site = join(import.meta.dirname, '../..');

    for (const { name } of PACKAGES) {
      // A major no package has a line of, so the version page links today's docs.
      const ledger = ledgerOf(name, ['99.0.0']);
      const releases = await page(`/releases/${name}/`, ledger);
      const version = await page(`/releases/${name}/99.0.0/`, ledger);

      const href = hrefOf(releases.body, `${name} package page`);

      assert.ok(href && existsSync(join(site, `${href}.md`)), name);
      assert.equal(hrefOf(version.body, 'Package page'), href);
    }
  });

  it('gives each fact a stable id, unique on the page', async () => {
    for (const version of ['1.9.0', '1.10.0', '1.11.0-rc.0']) {
      const doc = await page(`/releases/lit-ui-router/${version}/`);
      // An id is no role's property.
      const ids = [...doc.querySelectorAll('[id]')].map(({ id }) => id);

      assert.equal(new Set(ids).size, ids.length, version);
    }

    const doc = await page('/releases/lit-ui-router/1.9.0/');

    const termIds = [...doc.querySelectorAll('.facts dt[id]')].map(
      ({ id }) => id,
    );

    assert.deepEqual(termIds, [
      'status',
      'npm',
      'integrity',
      'deprecated',
      'install',
      'tag',
      'diff',
      'files',
      'docs',
    ]);
  });
});
