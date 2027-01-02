import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { mounts } from 'sample-app-routes';

import { type Surface, SURFACES } from '../../catalog/surfaces.ts';
import { mounts as releaseMounts } from '../../worker/releases/routes.ts';
import { LLMS_RELEASES } from '../llms.ts';
import { hasMarkdownCopy } from '../markdown-copies.ts';
import { RELEASES_PATH, releasesPath, STUB_DIR } from '../release-stubs.ts';
import {
  deadLinkIgnores,
  globPattern,
  pageUrl,
  runsWorkerFirst,
  sourceGlob,
  surfaceIn,
  surfaceOf,
} from '../surfaces.ts';
import { sitePages } from './page-sources.ts';
import { WORKER_FIRST } from './worker-first.ts';

const site = join(import.meta.dirname, '../..');

const workerPaths = SURFACES.flatMap(({ renderer, paths }) =>
  renderer === 'worker' ? paths : [],
);

/** Paths inside a glob: its literal text, and its `*` standing for one and for two segments. */
const samples = (glob: string): string[] =>
  glob.includes('*')
    ? [glob.replaceAll('*', 'x'), glob.replaceAll('*', 'x/y')]
    : [glob];

const pages = sitePages(site);

const row = (id: string, ...paths: string[]): Surface => ({
  id,
  paths,
  renderer: 'vitepress',
  sitemap: true,
  llms: 'pages',
  search: true,
  deadLinks: 'check',
});

describe('catalog/surfaces.ts', () => {
  it('names each row once', () => {
    const ids = SURFACES.map(({ id }) => id);

    assert.equal(new Set(ids).size, ids.length);
  });

  it('runs the worker first on every path of its worker rows', () => {
    assert.deepEqual(
      workerPaths
        .flatMap(samples)
        .filter((path) => !runsWorkerFirst(WORKER_FIRST, path)),
      [],
    );
  });

  it('runs the worker first on exactly the pages with a Markdown copy', () => {
    for (const url of pages.map(pageUrl))
      assert.equal(
        runsWorkerFirst(WORKER_FIRST, url),
        hasMarkdownCopy(url),
        url,
      );
  });

  it('lists no run_worker_first pattern that neither a worker row nor a page needs', () => {
    const urls = pages.map(pageUrl);

    assert.deepEqual(
      WORKER_FIRST.filter(
        (pattern) =>
          !pattern.startsWith('!') &&
          !workerPaths.some((path) => path === pattern) &&
          !urls.some((url) => globPattern(pattern).test(url)),
      ),
      [],
    );
  });

  it('excepts only the site page and the release stubs from having a Markdown copy', () => {
    assert.deepEqual(
      SURFACES.filter(
        ({ renderer, llms }) =>
          (renderer === 'vitepress' || renderer === 'typedoc') &&
          llms === false,
      ).map(({ id }) => id),
      ['site', 'release-stubs'],
    );
  });

  it('gives every server-routed mount a worker row, with its bare path and its subpaths', () => {
    for (const mount of [
      ...Object.keys(mounts),
      ...Object.keys(releaseMounts),
    ]) {
      for (const path of [mount, `${mount}/*`]) {
        assert.ok(
          workerPaths.some((glob) => glob === path),
          path,
        );
      }
    }
  });

  it('owns the paths inside each glob by the row that lists it', () => {
    for (const { id, paths } of SURFACES) {
      for (const path of paths.flatMap(samples)) {
        assert.equal(surfaceOf(path).id, id, path);
      }
    }
  });

  it('renders every Markdown page in a row VitePress renders', () => {
    const shadowed = pages.flatMap((source) => {
      const { id, renderer } = surfaceOf(pageUrl(source));

      return renderer === 'vitepress' || renderer === 'typedoc'
        ? []
        : [`${source}: ${id}`];
    });

    assert.deepEqual(shadowed, []);
  });

  it('puts the release stubs, the releases pages and the llms.txt Releases section where the settings expect', () => {
    assert.equal(surfaceOf(`/${STUB_DIR}/lit-ui-router`).id, 'release-stubs');
    assert.equal(surfaceOf(RELEASES_PATH).id, 'releases');
    assert.equal(surfaceOf(releasesPath('lit-ui-router')).id, 'releases');

    const linked = Array.from(
      LLMS_RELEASES.matchAll(/\]\(https:\/\/lit-ui-router\.dev(\/[^)]*)\)/g),
      ([, path = '']) => surfaceOf(path).id,
    );

    assert.deepEqual(
      [...new Set(linked)],
      SURFACES.filter(({ llms }) => llms === 'section').map(({ id }) => id),
    );
  });
});

describe('runsWorkerFirst', () => {
  it('gives a path to the worker when a pattern matches, unless a ! one does too', () => {
    const patterns = ['/docs/*', '!/docs/old*'];

    assert.equal(runsWorkerFirst(patterns, '/docs/new'), true);
    assert.equal(runsWorkerFirst(patterns, '/docs/old/page'), false);
    assert.equal(runsWorkerFirst(patterns, '/other'), false);
  });
});

describe('surfaceIn', () => {
  const table = [
    row('docs', '/*'),
    row('reference', '/reference/*'),
    row('page', '/reference/page'),
    row('other', '/reference/a/*'),
  ];

  it('gives a path to the matching glob with the longest text before its first *, and a bare glob to any wildcard', () => {
    assert.equal(surfaceIn(table, '/guide').id, 'docs');
    assert.equal(surfaceIn(table, '/reference/a').id, 'reference');
    assert.equal(surfaceIn(table, '/reference/page').id, 'page');
    assert.equal(surfaceIn(table, '/reference/a/x').id, 'other');
    assert.equal(surfaceIn(table, '/reference/b/x').id, 'reference');
  });

  it('throws when two rows tie on a path, or none matches', () => {
    assert.throws(
      () =>
        surfaceIn([...table, row('twin', '/reference/*/y')], '/reference/b/y'),
      /\/reference\/b\/y: claimed by reference, twin/,
    );
    assert.throws(() => surfaceIn(table, 'guide'), /guide: no surface/);
  });
});

describe('pageUrl', () => {
  it('serves index pages at their folder and others without .md', () => {
    assert.equal(pageUrl('index.md'), '/');
    assert.equal(pageUrl('site/index.md'), '/site/');
    assert.equal(pageUrl('guides/route-guards.md'), '/guides/route-guards');
  });
});

describe('sourceGlob', () => {
  it('maps a folder to its index page and a trailing * to any depth', () => {
    assert.equal(sourceGlob('/site/'), 'site/index.md');
    assert.equal(sourceGlob('/package-releases/*'), 'package-releases/**');
    assert.equal(sourceGlob('/reference/*/*'), 'reference/*/**');
  });
});

describe('deadLinkIgnores', () => {
  const ignored = (url: string) =>
    deadLinkIgnores().some((ignore) =>
      ignore instanceof RegExp ? ignore.test(url) : url === ignore,
    );

  it('skips every link into an ignore row and the bare paths of an ignore-bare row', () => {
    assert.equal(ignored('/examples/helloworld/index'), true);
    assert.equal(ignored('/app'), true);
    assert.equal(ignored('/app/foo'), false);
    assert.equal(ignored('/app-hash'), false);
    assert.equal(ignored('/guides/route-guards'), false);
  });
});
