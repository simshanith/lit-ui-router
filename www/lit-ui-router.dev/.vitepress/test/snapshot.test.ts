import assert from 'node:assert/strict';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';

import { getAllByRole, getByRole } from '@testing-library/dom';
import { workspaceRoot } from '@tools/bootstrap/root.ts';
import { parseHtml } from '@tools/lit-test-env/parse-html.ts';

import { REDIRECTS } from '../../catalog/redirects.ts';
import { GENERATED_PAGES } from '../page-meta.ts';
import { matchRedirect, redirectLines, SNAPSHOT_PREFIX } from '../redirects.ts';
import {
  canonicalOf,
  canonicalPath,
  canonicalProblems,
  htmlPath,
  indexProblems,
  lineFiles,
  listPrefixes,
  manifestPath,
  markerBody,
  markerKey,
  md5Of,
  ownsKey,
  readSnapshotManifest,
  snapshotDigest,
  snapshotHeaders,
  snapshotLlmsTxt,
  snapshotPackage,
  snapshotPages,
  snapshotRedirects,
  snapshotRoot,
  snapshotTag,
  unversionWorkerLinks,
  uploadPlan,
  versionExampleLinks,
  withCanonical,
  writeSnapshotRules,
} from '../snapshot.ts';
import { lineAt, snapshotLines, WORKER_MOUNTS } from '../../worker/snapshot.ts';
import { pageUrl, surfaceOf } from '../surfaces.ts';
import {
  BUNDLED_MANIFEST,
  SITE_ORIGIN,
  type VersionManifest,
} from '../versions.ts';
import { pageSources } from './page-sources.ts';

const site = join(import.meta.dirname, '../..');

/** Parses a built page for `check`, then closes its happy-dom window: 400 open windows exhaust the heap. */
async function withPage(file: string, check: (doc: Document) => void) {
  const doc = parseHtml(readFileSync(file, 'utf8'));

  try {
    check(doc);
  } finally {
    // SAFETY: parseHtml's document belongs to a happy-dom window, whose happyDOM handle lib.dom doesn't declare.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- happy-dom declares its DOM apart from lib.dom
    const window = doc.defaultView as unknown as {
      happyDOM: { close: () => Promise<void> };
    };

    await window.happyDOM.close();
  }
}

/** A temporary build output holding these files. */
function outDir(files: Record<string, string> | string[]): string {
  const dir = mkdtempSync(join(tmpdir(), 'snapshot-'));

  const entries = Array.isArray(files)
    ? files.map((file) => [file, ''] as const)
    : Object.entries(files);

  for (const [file, text] of entries) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }

  return dir;
}

describe('the version manifest', () => {
  it('gives every other version a snapshot tag and a path from its id', () => {
    for (const { id, path } of BUNDLED_MANIFEST.others) {
      assert.ok(snapshotTag(id), id);
      assert.equal(path, `/${id}/`);
    }
  });

  it('serves 1.x at the snapshot prefix', () => {
    assert.deepEqual(
      BUNDLED_MANIFEST.others.find(({ id }) => id === 'v1'),
      {
        id: 'v1',
        label: '1.x',
        path: SNAPSHOT_PREFIX,
        tag: 'lit-ui-router-ssr@0.15.1',
      },
    );
  });

  it('hands each version path to the worker, out of the sitemap, llms.txt and search', () => {
    for (const { path } of BUNDLED_MANIFEST.others) {
      for (const url of [path.slice(0, -1), path, `${path}guides/a`]) {
        const surface = surfaceOf(url);

        assert.equal(surface.id, `snapshot-${path.slice(1, -1)}`, url);
        assert.equal(surface.renderer, 'worker', url);
        assert.equal(surface.sitemap, false, url);
        assert.equal(surface.llms, false, url);
        assert.equal(surface.search, false, url);
      }
    }
  });
});

const LINED: VersionManifest = {
  ...BUNDLED_MANIFEST,
  packages: {
    'lit-ui-router-mobx': [
      { id: 'v1', tag: 'lit-ui-router-mobx@1.5.1', status: 'frozen' },
    ],
  },
};

describe("a package line's snapshot", () => {
  it("takes its tag from the package's lines", () => {
    assert.equal(
      snapshotTag('lit-ui-router-mobx/v1', LINED),
      'lit-ui-router-mobx@1.5.1',
    );
    assert.equal(snapshotTag('lit-ui-router-mobx/v2', LINED), undefined);
    assert.equal(snapshotTag('ui-router-mobx/v1', LINED), undefined);
  });

  it('is baked in a folder of its own', () => {
    assert.equal(snapshotRoot('v1'), `${snapshotPackage('v1')}/dist`);
    assert.notEqual(
      snapshotRoot('lit-ui-router-mobx/v1'),
      snapshotRoot('ui-router-mobx/v1'),
    );
  });
});

describe('unversionWorkerLinks', () => {
  it('sends links into the worker mounts to the root, in attributes and string literals', () => {
    assert.equal(
      unversionWorkerLinks(
        '<a href="/v1/releases/" target="_self">R</a><a href="/v1/app-mobx">M</a>',
        '/v1/',
      ),
      '<a href="/releases/" target="_self">R</a><a href="/app-mobx">M</a>',
    );
    assert.equal(
      unversionWorkerLinks('h("a",{href:"/v1/app"}),`/v1/gh/x`', '/v1/'),
      'h("a",{href:"/app"}),`/gh/x`',
    );
    assert.equal(
      unversionWorkerLinks('\\"/v1/releases\\"', '/v1/'),
      '\\"/releases\\"',
    );
  });

  it('leaves the snapshot pages and lookalike paths alone', () => {
    const text =
      '<a href="/v1/guides/">G</a><a href="/v1/applications">A</a><a href="/v1/package-releases/x">S</a>';

    assert.equal(unversionWorkerLinks(text, '/v1/'), text);
  });

  it('covers every worker mount but the snapshots', () => {
    assert.ok(WORKER_MOUNTS.includes('/releases'));
    assert.ok(WORKER_MOUNTS.includes('/app'));
    assert.ok(!WORKER_MOUNTS.includes('/v1'));
    assert.ok(WORKER_MOUNTS.every((mount) => !mount.includes('*')));
  });
});

describe('versionExampleLinks', () => {
  it('moves the built examples under the base and leaves other paths', () => {
    assert.equal(
      versionExampleLinks(
        '<iframe src="/examples/helloworld/"></iframe><a href="/v1/examples/">E</a><script src="/examples/helloworld/assets/a.js">',
        '/v1/',
        ['helloworld'],
      ),
      '<iframe src="/v1/examples/helloworld/"></iframe><a href="/v1/examples/">E</a><script src="/v1/examples/helloworld/assets/a.js">',
    );
  });
});

describe('snapshotLlmsTxt', () => {
  it('moves page URLs under the base, keeps worker URLs at the root, and names the latest', () => {
    const text = `# Lit UI Router\n\n> Routing\n\n- [Guide](${SITE_ORIGIN}/guides/a.md): a\n- [Releases](${SITE_ORIGIN}/releases/): r\n`;

    assert.equal(
      snapshotLlmsTxt(text, '/v1/', '1.x'),
      `# Lit UI Router\n\n> These are the 1.x docs, kept as they were at their last release. The latest docs are at ${SITE_ORIGIN}/llms.txt.\n\n> Routing\n\n- [Guide](${SITE_ORIGIN}/v1/guides/a.md): a\n- [Releases](${SITE_ORIGIN}/releases/): r\n`,
    );
  });

  it('leaves a URL the build already wrote under the base where it is', () => {
    const text = `# Lit UI Router\n\n> Routing\n\n- [Guide](${SITE_ORIGIN}/v1/guides/a.md): a\nurl: ${SITE_ORIGIN}/guides/b.md\n`;

    const moved = snapshotLlmsTxt(text, '/v1/', '1.x');

    assert.ok(moved.includes(`${SITE_ORIGIN}/v1/guides/a.md`));
    assert.ok(moved.includes(`${SITE_ORIGIN}/v1/guides/b.md`));
    assert.ok(!moved.includes('/v1/v1/'));
  });
});

describe('canonicalPath', () => {
  const dir = outDir(['index.html', 'guides/a.html', 'guides/index.html']);

  const moved = [{ from: '/guides/old', to: '/guides/a', status: 301 }];

  it('keeps a page the main build serves, follows a moved one, and falls back to the home page', () => {
    assert.equal(canonicalPath('/guides/a', dir, moved), '/guides/a');
    assert.equal(canonicalPath('/guides/', dir, moved), '/guides/');
    assert.equal(canonicalPath('/guides/old', dir, moved), '/guides/a');
    assert.equal(canonicalPath('/guides/gone', dir, moved), '/');
  });

  it('maps page files to their clean URLs', () => {
    assert.equal(htmlPath('index.html'), '/');
    assert.equal(htmlPath('guides/index.html'), '/guides/');
    assert.equal(htmlPath('guides/a.html'), '/guides/a');
  });
});

describe('withCanonical', () => {
  it('replaces an earlier canonical link with one, which canonicalOf reads back', () => {
    const html = withCanonical(
      withCanonical(
        '<html><head><title>t</title></head><body></body></html>',
        `${SITE_ORIGIN}/a`,
      ),
      `${SITE_ORIGIN}/guides/b`,
    );

    const doc = parseHtml(html);

    // Head metadata has no role, so a selector is the only lookup.
    const links = [...doc.querySelectorAll('link[rel="canonical"]')];

    assert.deepEqual(
      links.map((link) => link.getAttribute('href')),
      [`${SITE_ORIGIN}/guides/b`],
    );
    assert.equal(canonicalOf(html), '/guides/b');
    assert.equal(canonicalOf('<html><head></head></html>'), undefined);
  });
});

describe("the snapshot Worker's rules", () => {
  it('send each worker mount under the prefix to the mount, statics first', async () => {
    const rules = snapshotRedirects('/v1/');

    assert.ok(rules.length > 0);

    for (const { from, to } of rules) {
      assert.ok(from.startsWith(SNAPSHOT_PREFIX), from);
      assert.equal(surfaceOf(to.replace(':splat', 'x')).renderer, 'worker', to);
      assert.ok(!to.startsWith('/v1'), to);
    }

    const root = outDir([]);

    await writeSnapshotRules(root, '/v1/', '/*\n  A: b\n');

    const lines = readFileSync(join(root, '_redirects'), 'utf8')
      .trimEnd()
      .split('\n');

    assert.ok(lines.includes('/v1/releases /releases 301'));
    assert.ok(lines.includes('/v1/releases/* /releases/:splat 301'));

    const firstDynamic = lines.findIndex((line) => line.includes('*'));

    assert.ok(lines.slice(firstDynamic).every((line) => line.includes('*')));
  });

  it('move the main headers under the prefix, Link targets included', () => {
    assert.equal(
      snapshotHeaders(
        '/*\n  X: y\n  Link: </llms.txt>; rel="describedby", </introduction>; rel="service-doc"\n\n/assets/*\n  ! Link\n',
        '/v1/',
      ),
      '/v1/*\n  X: y\n  Link: </v1/llms.txt>; rel="describedby", </v1/introduction>; rel="service-doc"\n\n/v1/assets/*\n  ! Link\n',
    );
  });
});

describe('snapshotDigest', () => {
  it('counts the files and bytes and hashes their sha256sum listing', () => {
    const root = outDir({ 'v1/index.html': 'abc', _headers: 'de' });

    assert.deepEqual(snapshotDigest(root), {
      files: 2,
      bytes: 5,
      // sha256sum of the listing of `printf de | sha256sum` and `printf abc | sha256sum`, by path
      sha256:
        '7972389e97fa1697e4de43d07a591fccf05ac95473d1789712ac8b6a2fcf9199',
    });
  });
});

describe('canonicalProblems', () => {
  it('flags a target the main build neither serves nor redirects', () => {
    const dir = outDir(['guides/a.html']);

    const manifest = {
      tag: 't',
      files: 0,
      bytes: 0,
      sha256: '0'.repeat(64),
      pages: {
        '/v1/guides/a': '/guides/a',
        '/v1/guides/old': '/guides/old',
        '/v1/guides/gone': '/guides/gone',
      },
    };

    assert.deepEqual(
      canonicalProblems(manifest, dir, [
        { from: '/guides/old', to: '/guides/a', status: 301 },
      ]),
      [
        '/v1/guides/gone: its canonical /guides/gone is neither served nor redirected',
      ],
    );
  });
});

describe('the committed manifests', () => {
  it('cover every listed version and package line, at its tag', () => {
    for (const { id } of snapshotLines(BUNDLED_MANIFEST)) {
      assert.ok(existsSync(manifestPath(id)), `${id}: not published`);
      assert.equal(readSnapshotManifest(id).tag, snapshotTag(id), id);
    }
  });
});

describe('the committed 1.x manifest', () => {
  const manifest = readSnapshotManifest('v1');

  it('names the tag the recipe builds from and lists every page under the prefix', () => {
    assert.equal(manifest.tag, snapshotTag('v1'));

    const pages = Object.entries(manifest.pages);

    assert.ok(pages.length > 400, String(pages.length));

    for (const [page, target] of pages) {
      assert.ok(page.startsWith(SNAPSHOT_PREFIX), page);
      assert.ok(target.startsWith('/') && !target.startsWith('/v1/'), target);
    }
  });

  // The build checks every target against its output; generated pages exist only there.
  it('points every hand-written canonical at a page or a redirect', () => {
    const sources = new Set(pageSources(site).map(pageUrl));

    const generated = GENERATED_PAGES.map(
      (glob) => `/${glob.slice(0, glob.indexOf('*'))}`,
    );

    const redirects = redirectLines(REDIRECTS);

    const dead = Object.entries(manifest.pages).filter(
      ([, target]) =>
        !sources.has(target) &&
        !generated.some((prefix) => target.startsWith(prefix)) &&
        !matchRedirect(redirects, target),
    );

    assert.deepEqual(dead, []);
  });
});

const v1 = join(workspaceRoot, snapshotPackage('v1'), 'dist', 'v1');

describe(
  'the built 1.x snapshot',
  {
    skip:
      !existsSync(join(v1, 'index.html')) &&
      'no built snapshot: run scripts/docs-snapshot.ts',
  },
  () => {
    it('shows the banner on every prerendered page, linking the same page in latest, and its canonical', async () => {
      // VitePress renders its 404 page on the client only.
      const pages = (await snapshotPages(v1)).filter(
        (page) => page !== '404.html',
      );

      const manifest = readSnapshotManifest('v1');

      assert.ok(pages.length > 400, String(pages.length));

      for (const page of pages) {
        const html = readFileSync(join(v1, page), 'utf8');

        assert.equal(
          canonicalOf(html),
          manifest.pages[`/v1${htmlPath(page)}`],
          page,
        );

        await withPage(join(v1, page), (doc) => {
          const banner = getByRole(doc.body, 'note', { name: 'Docs version' });

          assert.equal(
            getByRole(banner, 'link', { name: 'Go to latest' }).getAttribute(
              'href',
            ),
            htmlPath(page),
            page,
          );
        });
      }
    });

    it('lists the versions in the top nav, each at the same page', async () => {
      await withPage(join(v1, 'guides/route-guards.html'), (doc) => {
        const nav = getByRole(doc.body, 'navigation', {
          name: 'Main Navigation',
        });

        assert.ok(getByRole(nav, 'button', { name: '1.x' }));
        assert.equal(
          getByRole(nav, 'link', { name: 'latest' }).getAttribute('href'),
          `${SITE_ORIGIN}/guides/route-guards`,
        );
        assert.equal(
          getByRole(nav, 'link', { name: '1.x' }).getAttribute('href'),
          `${SITE_ORIGIN}/v1/guides/route-guards`,
        );
      });
    });

    it('links the worker mounts at the root', async () => {
      let hrefs: string[] = [];

      await withPage(join(v1, 'guides/unmatched-urls.html'), (doc) => {
        hrefs = getAllByRole(doc.body, 'link').map(
          (link) => link.getAttribute('href') ?? '',
        );
      });

      assert.ok(hrefs.includes('/releases/'));
      assert.ok(hrefs.includes('/app'));
      assert.deepEqual(
        hrefs.filter((href) =>
          WORKER_MOUNTS.some((mount) =>
            href.startsWith(`${SNAPSHOT_PREFIX}${mount.slice(1)}`),
          ),
        ),
        [],
      );
    });

    it('carries its own llms.txt with its pages under the prefix', () => {
      const text = readFileSync(join(v1, 'llms.txt'), 'utf8');

      assert.match(text, /These are the 1\.x docs/);
      assert.ok(text.includes(`${SITE_ORIGIN}/v1/guides/`));
      assert.ok(!text.includes(`${SITE_ORIGIN}/guides/`));
      assert.ok(!text.includes('](/guides/'));
    });
  },
);

describe('indexProblems', () => {
  it('flags a main index that lists a snapshot URL', async () => {
    const dir = outDir({
      'sitemap-pages.xml': `<loc>${SITE_ORIGIN}/v1/guides/a</loc>`,
      'llms.txt': `- [A](${SITE_ORIGIN}/guides/a.md)`,
      'llms-full.txt': '',
    });

    assert.deepEqual(await indexProblems(BUNDLED_MANIFEST, dir), [
      `sitemap-pages.xml: lists ${SITE_ORIGIN}/v1/`,
    ]);
  });

  it("flags a package line's page and reference, not the unversioned ones or another major's", async () => {
    const dir = outDir({
      'sitemap-pages.xml': `<loc>${SITE_ORIGIN}/reference/lit-ui-router-mobx/v1/classes/A</loc>`,
      'llms.txt': `- [A](${SITE_ORIGIN}/packages/lit-ui-router-mobx/v1.md)`,
      'llms-full.txt': `url: ${SITE_ORIGIN}/packages/lit-ui-router-mobx.md\nurl: ${SITE_ORIGIN}/packages/lit-ui-router-mobx/v10.md`,
    });

    assert.deepEqual(await indexProblems(LINED, dir), [
      `sitemap-pages.xml: lists ${SITE_ORIGIN}/reference/lit-ui-router-mobx/v1/`,
      `llms.txt: lists ${SITE_ORIGIN}/packages/lit-ui-router-mobx/v1/`,
    ]);
  });

  it('flags the root-relative URLs the llms plugin lists, not a link in a page body', async () => {
    const page = '/packages/lit-ui-router-mobx/v1';

    const listed = outDir({
      'sitemap-pages.xml': '',
      'llms.txt': `- [A](${page}.md): a`,
      'llms-full.txt': `---\nurl: ${page}.md\n---\n`,
    });

    assert.deepEqual(await indexProblems(LINED, listed), [
      `llms.txt: lists ${SITE_ORIGIN}${page}/`,
      `llms-full.txt: lists ${SITE_ORIGIN}${page}/`,
    ]);

    const linked = outDir({
      'sitemap-pages.xml': '',
      'llms.txt': '- [A](/packages/lit-ui-router-mobx.md): a',
      'llms-full.txt': `---\nurl: /packages/lit-ui-router-mobx.md\n---\n\nSee the [1.x version](${page}).\n`,
    });

    assert.deepEqual(await indexProblems(LINED, linked), []);
  });
});

describe('the snapshot upload', () => {
  const [site, pkg] = snapshotLines({
    others: [{ id: 'v1', path: '/v1/' }],
    packages: { 'ui-router-server': [{ id: 'v0' }] },
  });

  it("keys a line's files by URL path: under its roots, and the page at a bare root", () => {
    const dir = outDir([
      '_headers',
      '_redirects',
      'v1/index.html',
      'v1/assets/app.js',
      'v10/index.html',
      'packages/ui-router-server/v0.html',
      'packages/ui-router-server.html',
      'reference/ui-router-server/v0/index.html',
      'reference/ui-router-server/index.html',
    ]);

    assert.ok(site && pkg);
    assert.deepEqual(lineFiles(dir, site), [
      'v1/assets/app.js',
      'v1/index.html',
    ]);
    assert.deepEqual(lineFiles(dir, pkg), [
      'packages/ui-router-server/v0.html',
      'reference/ui-router-server/v0/index.html',
    ]);
  });

  it("lists a line's bare-root page and keeps a sibling major out", () => {
    assert.ok(site && pkg);
    assert.deepEqual(listPrefixes(site), ['v1']);
    assert.deepEqual(listPrefixes(pkg), [
      'packages/ui-router-server/v0',
      'reference/ui-router-server/v0',
    ]);
    assert.ok(ownsKey(pkg, 'packages/ui-router-server/v0.html'));
    assert.ok(!ownsKey(pkg, 'packages/ui-router-server/v01.html'));
    assert.ok(!ownsKey(site, 'v10/index.html'));
  });

  it('uploads what differs or is missing, and keeps what the build dropped', () => {
    assert.deepEqual(
      uploadPlan(
        new Map([
          ['v1/a', '1'],
          ['v1/b', '2'],
          ['v1/c', '3'],
        ]),
        new Map([
          ['v1/a', '1'],
          ['v1/b', 'x'],
          ['v1/old', '9'],
        ]),
      ),
      { upload: ['v1/b', 'v1/c'], unchanged: 1, stale: ['v1/old'] },
    );
  });

  it('records a publish under a key no line serves, without the page list', () => {
    assert.equal(markerKey('v1'), '_manifests/v1.json');
    assert.equal(lineAt(`/${markerKey('v1')}`), undefined);
    assert.deepEqual(
      JSON.parse(
        markerBody({
          tag: 't@1.0.0',
          files: 1,
          bytes: 2,
          sha256: 'a'.repeat(64),
          pages: { '/v1/': '/' },
        }),
      ),
      { tag: 't@1.0.0', files: 1, bytes: 2, sha256: 'a'.repeat(64) },
    );
  });

  it("hashes a file as R2's single-part ETag", () => {
    const dir = outDir({ 'llms.txt': 'llms' });

    assert.equal(
      md5Of(join(dir, 'llms.txt')),
      'a54750ca93027f5b2c652399259459ab',
    );
  });
});
