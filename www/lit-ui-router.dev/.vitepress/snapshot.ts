import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  globSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
} from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, sep } from 'node:path';
import type { RedirectLine } from 'ui-router-server/prerender';
import * as v from 'valibot';

import { SURFACES } from '../catalog/surfaces.ts';
import {
  isSnapshotRow,
  notFoundKeys,
  type SnapshotLine,
  snapshotLines,
  WORKER_MOUNTS,
} from '../worker/snapshot.ts';
import { versionMenu } from './lines.ts';
import {
  isDynamic,
  matchRedirect,
  redirectsFileBody,
  servedFiles,
} from './redirects.ts';
import { surfaceOf } from './surfaces.ts';
import {
  BUNDLED_MANIFEST,
  packageLines,
  SITE_ORIGIN,
  type VersionManifest,
} from './versions.ts';

/** A package line's id, `<package>/v<N>`, as its package and line; undefined for a site-wide version's. */
export function splitLineId(
  id: string,
): { package: string; line: string } | undefined {
  const [name, line] = id.split('/');

  return name && line ? { package: name, line } : undefined;
}

/** The tag a line is built from, as the version manifest records it. */
export function snapshotTag(
  id: string,
  manifest: VersionManifest = BUNDLED_MANIFEST,
): string | undefined {
  const line = splitLineId(id);

  return line
    ? packageLines(manifest, line.package).find((l) => l.id === line.line)?.tag
    : manifest.others.find((other) => other.id === id)?.tag;
}

/** The `www/` package whose gitignored `dist/` holds a baked snapshot before its upload. */
export const snapshotPackage = (id: string): string =>
  `www/${id}.versions.lit-ui-router.dev`;

/** The gitignored folder, from the workspace root, that holds a line's bake, laid out as the bucket is. */
export const snapshotRoot = (id: string): string =>
  splitLineId(id)
    ? `www/lit-ui-router.dev/line/dist/${id}`
    : `${snapshotPackage(id)}/dist`;

/** Built files a snapshot drops: the root serves the live copies, and the worker serves the mounts. */
export const PRUNED = [
  '_headers',
  '_redirects',
  'robots.txt',
  'sitemap.xml',
  'sitemap-pages.xml',
  'versions.json',
  'release-pages.css',
  'release-diff.js',
  'assets/release-diff',
  ...WORKER_MOUNTS.flatMap((mount) => [
    `${mount.slice(1)}.html`,
    mount.slice(1),
  ]),
] as const;

const escapeRegExp = (text: string): string =>
  text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Longest first, so `/app` never claims `/app-mobx`.
const mountAlternation = [...WORKER_MOUNTS]
  .sort((a, b) => b.length - a.length)
  .map((mount) => escapeRegExp(mount.slice(1)))
  .join('|');

/** Drops the snapshot base from links into the worker's mounts, in HTML attributes and JS string literals alike. */
export function unversionWorkerLinks(text: string, base: string): string {
  const pattern = new RegExp(
    `(["'\`])${escapeRegExp(base)}(${mountAlternation})(?=[/"'\`?#\\\\])`,
    'g',
  );

  return text.replace(pattern, '$1/$2');
}

/** Moves links to the built examples under the base: the embeds were built at `/examples/<name>/`, and the main site's now show later code. */
export function versionExampleLinks(
  text: string,
  base: string,
  names: readonly string[],
): string {
  if (names.length === 0) return text;

  const pattern = new RegExp(
    `(["'\`(])/examples/(${names.map(escapeRegExp).join('|')})/`,
    'g',
  );

  return text.replace(pattern, `$1${base}examples/$2/`);
}

/** The built examples in a snapshot: each directory under examples/ with its own index.html. */
export const builtExamples = (dir: string): string[] =>
  globSync('examples/*/index.html', { cwd: dir })
    .map((file) => file.split('/')[1] ?? '')
    .sort();

/** A snapshot's llms.txt: its page URLs moved under the base unless the build already put them there, the worker's left at the root, and a note naming the latest. */
export function snapshotLlmsTxt(
  text: string,
  base: string,
  label: string,
): string {
  const pattern = new RegExp(
    `${escapeRegExp(SITE_ORIGIN)}/(?!${escapeRegExp(base.slice(1))})(?!(?:${mountAlternation})(?:[/)?#\\s]|$))`,
    'g',
  );

  const moved = text.replace(pattern, `${SITE_ORIGIN}${base}`);

  const note = `> These are the ${label} docs, kept as they were at their last release. The latest docs are at ${SITE_ORIGIN}/llms.txt.\n`;

  return moved.replace(/\n\n/, `\n\n${note}\n`);
}

/** VitePress stamps every page it renders; built examples and other copied HTML carry no stamp. */
const VITEPRESS_PAGE = '<meta name="generator" content="VitePress ';

/** The snapshot's VitePress pages, relative to its root. */
export async function snapshotPages(dir: string): Promise<string[]> {
  const pages: string[] = [];

  for (const file of globSync('**/*.html', { cwd: dir })) {
    if ((await readFile(join(dir, file), 'utf8')).includes(VITEPRESS_PAGE))
      pages.push(file);
  }

  return pages.sort();
}

/** A page file's clean URL path: `guides/index.html` is `/guides/`. */
export const htmlPath = (file: string): string =>
  `/${file.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '')}`;

/** Whether a page file is a 404 page, which has no canonical link. */
export const isNotFoundPage = (file: string): boolean =>
  basename(file) === '404.html';

/** Finishes a fresh build in place: drops the pruned files, sends its links into the worker's mounts to the root, and keeps its embeds on its own examples. */
export async function finishSnapshot(
  dir: string,
  base: string,
  label: string,
  sampleAppAssets: readonly string[],
): Promise<void> {
  for (const path of [
    ...PRUNED,
    ...sampleAppAssets.map((name) => `assets/${name}`),
  ])
    await rm(join(dir, path), { recursive: true, force: true });

  const examples = builtExamples(dir);

  for (const file of globSync('**/*.{html,js,css}', { cwd: dir })) {
    const path = join(dir, file);
    const text = await readFile(path, 'utf8');

    const next = versionExampleLinks(
      unversionWorkerLinks(text, base),
      base,
      examples,
    );

    if (next !== text) await writeFile(path, next);
  }

  for (const file of ['llms.txt', 'llms-full.txt']) {
    const path = join(dir, file);

    if (existsSync(path))
      await writeFile(
        path,
        snapshotLlmsTxt(await readFile(path, 'utf8'), base, label),
      );
  }
}

/** Whether a built site answers the path, as html_handling resolves it. */
const isServed = (outDir: string, path: string): boolean =>
  servedFiles(outDir, path).some((file) => existsSync(file));

/** The latest page a snapshot page points its canonical at: the same path, else where the main site moved it, else the home page. */
export function canonicalPath(
  path: string,
  outDir: string,
  redirects: readonly RedirectLine[],
  fallback = '/',
): string {
  if (isServed(outDir, path)) return path;

  const moved = matchRedirect(redirects, path)?.location.split(/[?#]/)[0];

  return moved && isServed(outDir, moved) ? moved : fallback;
}

/** The latest page a package line's page points its canonical at: the same page in the unversioned docs, else the package's. */
export function lineCanonicalPath(
  path: string,
  outDir: string,
  redirects: readonly RedirectLine[],
): string {
  const [latest] = versionMenu(BUNDLED_MANIFEST, path).entries;

  if (!latest) throw new Error(`${path}: not a page of a package line`);

  return canonicalPath(latest.href, outDir, redirects, latest.fallback);
}

/** Finishes a package line's build in place: its 404 page at each of its roots, and no file the line doesn't own. */
export function finishLine(dir: string, line: SnapshotLine): void {
  for (const root of line.roots) {
    const [key = ''] = notFoundKeys(root, root);

    mkdirSync(join(dir, dirname(key)), { recursive: true });
    copyFileSync(join(dir, '404.html'), join(dir, key));
  }

  const owned = new Set(lineFiles(dir, line));

  for (const file of globSync('**/*', { cwd: dir }))
    if (
      statSync(join(dir, file)).isFile() &&
      !owned.has(file.split(sep).join('/'))
    )
      rmSync(join(dir, file));
}

const ROOT_URL = /<[^>]*?\s(?:href|src)="(\/(?!\/)[^"?#]*)/g;

/** Links and sources on a package line's pages that name nothing: no file of the line, no page of a published site-wide version, nothing the main site serves. */
export async function lineLinkProblems(
  dir: string,
  outDir: string,
  redirects: readonly RedirectLine[],
): Promise<string[]> {
  const versions = BUNDLED_MANIFEST.others.flatMap(({ id, path }) =>
    existsSync(manifestPath(id))
      ? [{ path, pages: readSnapshotManifest(id).pages }]
      : [],
  );

  const answers = (path: string): boolean => {
    const version = versions.find((other) => path.startsWith(other.path));

    // A snapshot's manifest lists its pages alone, not its built examples.
    if (version)
      return (
        Object.hasOwn(version.pages, path) ||
        path.startsWith(`${version.path}examples/`)
      );

    return (
      isServed(dir, path) ||
      isServed(outDir, path) ||
      matchRedirect(redirects, path) !== null ||
      surfaceOf(path).renderer === 'worker'
    );
  };

  const problems = new Set<string>();

  for (const file of await snapshotPages(dir)) {
    const page = htmlPath(file);
    const html = await readFile(join(dir, file), 'utf8');

    // The banner's link, whose click falls back when today's docs dropped the page.
    const latest = versionMenu(BUNDLED_MANIFEST, page).entries[0]?.href;

    for (const [, path = ''] of html.matchAll(ROOT_URL))
      if (path !== latest && !answers(path))
        problems.add(`${page}: ${path} is no page`);
  }

  return [...problems];
}

const CANONICAL = /<link rel="canonical"[^>]*>\n?/g;

/** A page with its canonical link set to `href`, replacing any earlier one. */
export const withCanonical = (html: string, href: string): string =>
  html
    .replace(CANONICAL, '')
    .replace('</head>', `<link rel="canonical" href="${href}">\n</head>`);

/** The canonical link `withCanonical` wrote, read back as a path on the main site. */
export function canonicalOf(html: string): string | undefined {
  const href = /<link rel="canonical" href="([^"]+)">/.exec(html)?.[1];

  return href?.startsWith(SITE_ORIGIN)
    ? href.slice(SITE_ORIGIN.length)
    : undefined;
}

/**
 * Points every page of a finished snapshot at its latest counterpart, resolved against the main
 * site's build in `outDir`. The 404 page has none. Run again, it replaces the earlier links.
 */
export async function bakeCanonicals(
  dir: string,
  outDir: string,
  redirects: readonly RedirectLine[],
  latestOf = canonicalPath,
): Promise<void> {
  for (const file of await snapshotPages(dir)) {
    if (isNotFoundPage(file)) continue;
    const path = join(dir, file);
    const latest = latestOf(htmlPath(file), outDir, redirects);

    await writeFile(
      path,
      withCanonical(await readFile(path, 'utf8'), `${SITE_ORIGIN}${latest}`),
    );
  }
}

/** The snapshot's paths under the worker's mounts, sent to the mounts: its client renders some nav links with its base. */
export const snapshotRedirects = (base: string): RedirectLine[] =>
  SURFACES.flatMap(({ id, renderer, paths }) =>
    renderer === 'worker' && !isSnapshotRow(id)
      ? paths.map((path) => ({
          from: `${base}${path.slice(1)}`,
          to: path.replace(/\*$/, ':splat'),
          status: 301,
        }))
      : [],
  );

/** The main site's `_headers` moved under the base: each rule's path and each `Link` target. */
export const snapshotHeaders = (text: string, base: string): string =>
  text
    .replace(/^\/(\S*)$/gm, `${base}$1`)
    .replace(/<\/([^>]*)>/g, `<${base}$1>`);

/** Writes the assets-only snapshot Worker's `_redirects` and `_headers` beside the `base` folder; the bucket route applies the same rules itself. */
export async function writeSnapshotRules(
  root: string,
  base: string,
  headers: string,
): Promise<void> {
  const redirects = snapshotRedirects(base);

  await writeFile(
    join(root, '_redirects'),
    redirectsFileBody([
      ...redirects.filter((rule) => !isDynamic(rule)),
      ...redirects.filter(isDynamic),
    ]),
  );
  await writeFile(join(root, '_headers'), snapshotHeaders(headers, base));
}

/** The record of a deployed snapshot that the repo keeps instead of its files. */
export const SnapshotManifest = v.object({
  tag: v.pipe(v.string(), v.nonEmpty()),
  files: v.pipe(v.number(), v.integer()),
  bytes: v.pipe(v.number(), v.integer()),
  /** sha256 of the `sha256sum` listing of every file under the assets root, sorted by path. */
  sha256: v.pipe(v.string(), v.regex(/^[0-9a-f]{64}$/)),
  /** Each snapshot page's path, mapped to the main-site path its canonical link names. */
  pages: v.record(v.string(), v.string()),
});

export type SnapshotManifest = v.InferOutput<typeof SnapshotManifest>;

/** Where the repo keeps a version's snapshot manifest. */
export const manifestPath = (id: string): string =>
  join(import.meta.dirname, '..', 'catalog', 'snapshots', `${id}.json`);

/** A version's committed snapshot manifest. */
export const readSnapshotManifest = (id: string): SnapshotManifest =>
  v.parse(SnapshotManifest, JSON.parse(readFileSync(manifestPath(id), 'utf8')));

/** The file count, byte total and digest of an assets root. */
export function snapshotDigest(
  root: string,
): Pick<SnapshotManifest, 'files' | 'bytes' | 'sha256'> {
  const files = globSync('**/*', { cwd: root })
    .filter((file) => statSync(join(root, file)).isFile())
    .sort();

  const listing = files
    .map(
      (file) =>
        `${createHash('sha256')
          .update(readFileSync(join(root, file)))
          .digest('hex')}  ${file}\n`,
    )
    .join('');

  return {
    files: files.length,
    bytes: files.reduce(
      (sum, file) => sum + statSync(join(root, file)).size,
      0,
    ),
    sha256: createHash('sha256').update(listing).digest('hex'),
  };
}

/** Canonical targets the main build in `outDir` neither serves nor redirects: a moved page owes a redirect. */
export function canonicalProblems(
  manifest: SnapshotManifest,
  outDir: string,
  redirects: readonly RedirectLine[],
): string[] {
  return Object.entries(manifest.pages).flatMap(([page, target]) =>
    isServed(outDir, target) || matchRedirect(redirects, target)
      ? []
      : [`${page}: its canonical ${target} is neither served nor redirected`],
  );
}

/** The main build's indexes that must not list a snapshot page. */
export const MAIN_INDEXES = [
  'sitemap-pages.xml',
  'llms.txt',
  'llms-full.txt',
] as const;

/** What precedes a root-relative URL the llms plugin lists; a page body in llms-full.txt may link a snapshot. */
const RELATIVE_LISTING = {
  'llms.txt': String.raw`\]\(`,
  'llms-full.txt': '^url: ',
};

/** Indexes in `outDir` that name a URL under one of the manifest's other versions or package lines. */
export async function indexProblems(
  manifest: VersionManifest,
  outDir: string,
): Promise<string[]> {
  const problems: string[] = [];

  for (const file of MAIN_INDEXES) {
    const text = await readFile(join(outDir, file), 'utf8');

    const listed = [
      escapeRegExp(SITE_ORIGIN),
      ...(file === 'sitemap-pages.xml' ? [] : [RELATIVE_LISTING[file]]),
    ].join('|');

    for (const root of snapshotLines(manifest).flatMap(({ roots }) => roots)) {
      // A package page's URL is its bare root, with `.md` in llms.txt.
      const pattern = new RegExp(
        `(?:${listed})${escapeRegExp(root.slice(0, -1))}(?![\\w-])`,
        'm',
      );

      if (pattern.test(text))
        problems.push(`${file}: lists ${SITE_ORIGIN}${root}`);
    }
  }

  return problems;
}

/** The bucket key of a line's published-snapshot record, outside every line's roots so the worker never serves it. */
export const markerKey = (id: string): string => `_manifests/${id}.json`;

/** The record a publish stores beside a line's files: the manifest without its page list. */
export const markerBody = ({
  tag,
  files,
  bytes,
  sha256,
}: SnapshotManifest): string =>
  `${JSON.stringify({ tag, files, bytes, sha256 })}\n`;

/** A file's MD5, hex: R2's ETag for an object uploaded in one part. */
export const md5Of = (file: string): string =>
  createHash('md5').update(readFileSync(file)).digest('hex');

/** Whether a bucket key is a line's: under one of its roots, or the page at a bare root. */
export const ownsKey = (line: SnapshotLine, key: string): boolean =>
  line.roots.some(
    (prefix) =>
      `/${key}`.startsWith(prefix) ||
      `/${key}` === `${prefix.slice(0, -1)}.html`,
  );

/** The file a finished bake holds, from its root: a package line's own page, or the rules written last to a site-wide one. */
export const bakedFile = ({ site, roots: [root = ''] }: SnapshotLine): string =>
  site ? '_redirects' : `${root.slice(1, -1)}.html`;

/** The files under a built root that a line serves, as bucket keys. */
export function lineFiles(root: string, line: SnapshotLine): string[] {
  return globSync('**/*', { cwd: root })
    .flatMap((file) => {
      const key = file.split(sep).join('/');

      return statSync(join(root, file)).isFile() && ownsKey(line, key)
        ? [key]
        : [];
    })
    .sort();
}

/** The list prefixes that cover a line's keys: each root without its slash, so the bare-root page is listed too; filter with `ownsKey`. */
export const listPrefixes = (line: SnapshotLine): string[] => [
  ...new Set(line.roots.map((prefix) => prefix.slice(1, -1))),
];

/** What a publish sends, and what it leaves. */
export interface UploadPlan {
  /** Keys whose bucket ETag differs from the local MD5, or that the bucket lacks. */
  upload: string[];
  unchanged: number;
  /** Keys the bucket holds that the build lacks; a publish keeps them. */
  stale: string[];
}

/** Compares a build's MD5s with the bucket's ETags. */
export function uploadPlan(
  local: ReadonlyMap<string, string>,
  remote: ReadonlyMap<string, string>,
): UploadPlan {
  const upload = [...local.keys()].filter(
    (key) => remote.get(key) !== local.get(key),
  );

  return {
    upload,
    unchanged: local.size - upload.length,
    stale: [...remote.keys()].filter((key) => !local.has(key)),
  };
}
