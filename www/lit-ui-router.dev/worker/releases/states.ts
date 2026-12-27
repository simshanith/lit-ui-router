// The page router's states: each mount's route table with views, ledger resolves and representations attached, and its response states' handlers by name.
import type { Status } from '@tools/release-ledger';
import {
  type Link,
  type UnlinkedVersionDocument,
  versionDocument,
} from '@tools/release-ledger/version-document';
import type { RawParams, StateDeclaration, Transition } from '@uirouter/core';
import type { LitStateDeclaration } from 'lit-ui-router/pure';
import type { ResponseHandlers } from 'lit-ui-router-ssr';
import { mergeSearch } from 'ui-router-server';
import type { ResponseState } from 'ui-router-server';
import * as v from 'valibot';
import { LAYOUT } from '@www/release-diffs.lit-ui-router.dev/layout';

import type { DiffIndex, DiffPair, ReleaseDiffs } from './diff-data.ts';
import { type CacheKey, FRESH_MS, urlKey } from './edge-cache.ts';
import {
  type DistTags,
  distTagsOf,
  type LedgerPackage,
  type LedgerReader,
  type LedgerVersion,
  latestOf,
  isReversed,
  NotInLedger,
  ordered,
  packagesOf,
  type PublishedPair,
  type PublishRun,
  publishRunOf,
  recentOf,
  taggedOf,
  UNREAD_DIST_TAGS,
  versionIn,
  versionsOf,
} from './ledger.ts';
import { FILE_FILTERS, type FileFilter } from './npm-diff/file-filter.ts';
import type { NotesReader, ReleaseNotes } from './notes.ts';
import {
  DEFAULT_RECENT,
  GH_MOUNT,
  ghRoutes,
  RECENT_PARAM,
  RELEASES_MOUNT,
  releaseRoutes,
} from './routes.ts';
import {
  inSitemap,
  type SitemapEntry,
  sitemapEntries,
  sitemapXml,
} from './sitemap.ts';
import {
  CompareView,
  diffUrl,
  filesDiffPath,
  NotFoundView,
  npmVersionUrl,
  PackageView,
  publishRunUrl,
  ReleasesView,
  releaseUrl,
  tagUrl,
  VersionView,
} from './views.ts';

type Route = (typeof releaseRoutes)[number] | (typeof ghRoutes)[number];

type RouteName = Route['name'];

type ResponseName = ResponseState<Route>;

/** What each state's view or responder reads from its resolves. */
interface ResolvesOf {
  releases: {
    packages: readonly LedgerPackage[];
    recent: LedgerVersion[] | null;
  };
  'releases.sitemap': { sitemap: SitemapEntry[] };
  'releases.package': {
    versions: LedgerVersion[];
    notes: ReleaseNotes;
    distTags: DistTags;
  };
  'releases.package.latest': { latest: LedgerVersion };
  'releases.package.tag': { tagged: LedgerVersion };
  'releases.package.diff': { compare: string };
  'releases.package.compare': {
    pair: PublishedPair;
    versions: LedgerVersion[];
    notes: ReleaseNotes;
  };
  'releases.package.compare.index': { index: DiffIndex };
  'releases.package.compare.files': { files: ReadableStream<Uint8Array> };
  'releases.package.compare.patch': {
    pair: PublishedPair;
    patch: ReadableStream<Uint8Array>;
  };
  'releases.package.version': {
    release: LedgerVersion;
    versions: LedgerVersion[];
    latest: LedgerVersion | null;
    notes: ReleaseNotes;
    distTags: DistTags;
    publishRun: PublishRun | null;
  };
  githubRelease: { latest: LedgerVersion };
  notFound: object;
}

/** A HAL document as a mapper returns it; the mount adds its `self` link. */
export interface Representable {
  _links: Readonly<Record<string, Link | undefined>>;
}

/** What a mapper reads: the landed state's resolves and params, and the answer's headers, where it may set `Cache-Control` and `Retry-After`. */
export interface RepresentationContext<Resolves> {
  resolves: Resolves;
  params: RawParams;
  headers: Headers;
}

/** A page state's answers beyond its view, by the media type a request asks for; the mount serves JSON as `application/hal+json`. */
export interface Representations<Resolves> {
  'application/json': (
    context: RepresentationContext<Resolves>,
  ) => Representable;
}

/** A state as the page router registers it. */
export interface ReleaseState extends StateDeclaration {
  name: string;
  /** Set on a response state whose answer the edge may cache; absent, every request reaches the ledger. */
  cacheKey?: CacheKey;
  /** Set on a page state that also answers as data; its answers never enter the edge cache, which keys on the url alone. */
  representations?: Representations<never>;
}

// A response state may name a cache key and a page state representations, never one state both.
type Attached = {
  [Name in RouteName]: Omit<LitStateDeclaration<ResolvesOf[Name]>, 'name'> &
    (Name extends ResponseName
      ? { cacheKey?: CacheKey }
      : { representations?: Representations<ResolvesOf[Name]> });
};

// SAFETY: every param these states declare is a string, and the url sets each one.
const paramsOf = (trans: Transition) =>
  trans.params() as { pkg: string; version: string; tag: string };

// SAFETY: an absent query param is undefined and a repeated one an array, neither of which names a version.
const diffParamsOf = (trans: Transition) =>
  trans.params() as { pkg: string; from: string; to: string; via: string };

const COMPARES = new Map([
  ['diffshub', diffUrl],
  ['files', filesDiffPath],
]);

/** The url `via` compares the older of `from` and `to` with the newer at, or a `NotInLedger` rejection when either is unknown, they are one version, or either lacks what `via` needs. */
const compareIn = (
  versions: readonly LedgerVersion[],
  { pkg, from, to, via }: ReturnType<typeof diffParamsOf>,
): string => {
  const pair = ordered(
    versionIn(versions, { pkg, version: from }),
    versionIn(versions, { pkg, version: to }),
  );

  const url = pair && COMPARES.get(via)?.(pair.from, pair.to);

  if (!url) throw new NotInLedger(`${pkg}@${from}...${to} via ${via}`);

  return url;
};

/** Both versions' rows, or a `NotInLedger` rejection when either is unknown or never reached npm, or `from` doesn't precede `to`. */
const publishedPairIn = (
  versions: readonly LedgerVersion[],
  { pkg, from, to }: ReturnType<typeof diffParamsOf>,
): PublishedPair => {
  const fromRow = versionIn(versions, { pkg, version: from });
  const pair = ordered(fromRow, versionIn(versions, { pkg, version: to }));

  if (pair?.from !== fromRow)
    throw new NotInLedger(`${pkg}@${from}...${to} older first`);

  if (filesDiffPath(pair.from, pair.to) === null)
    throw new NotInLedger(`${pkg}@${from}...${to} on npm`);

  return pair;
};

const versionPath = ({ name, version }: LedgerVersion): string =>
  `${RELEASES_MOUNT}/${encodeURIComponent(name)}/${encodeURIComponent(version)}/`;

const found = (location: string, maxAge = 60): Response =>
  new Response(null, {
    status: 302,
    headers: {
      Location: location,
      'Cache-Control': `public, max-age=${maxAge}`,
    },
  });

const latestResolve = (ledger: LedgerReader) => ({
  token: 'latest',
  deps: ['$transition$'],
  resolveFn: (trans: Transition) => latestOf(ledger)(paramsOf(trans)),
});

/** The package page labels versions and a version's document lists its tags; the other child states never read them. */
const READS_DIST_TAGS = new Set([
  'releases.package',
  'releases.package.version',
]);

const distTagsResolve = (ledger: LedgerReader) => ({
  token: 'distTags',
  deps: ['$transition$'],
  resolveFn: (trans: Transition): Promise<DistTags> =>
    READS_DIST_TAGS.has(trans.to().name ?? '')
      ? distTagsOf(ledger)(paramsOf(trans))
      : Promise.resolve(new Map()),
});

const IMMUTABLE = 'public, max-age=31536000, immutable';

/** Every listed package's versions, newest first, or a `NotInLedger` rejection while the catalog keeps the space out of the sitemap. */
const sitemapOf =
  (ledger: LedgerReader) =>
  async (packages: readonly LedgerPackage[]): Promise<SitemapEntry[]> => {
    if (!inSitemap()) throw new NotInLedger('no releases sitemap');

    const versions = await Promise.all(
      packages.map(({ name }) => versionsOf(ledger)({ pkg: name })),
    );

    return sitemapEntries(packages, versions);
  };

const PATCH_TYPE = 'text/x-diff; charset=utf-8';

/** A data route's answer: a pair's published files never change, so neither does it. */
const data = (
  body: string | ReadableStream<Uint8Array>,
  type: string,
  headers: Record<string, string> = {},
): Response =>
  new Response(body, {
    headers: { 'Content-Type': type, 'Cache-Control': IMMUTABLE, ...headers },
  });

/** The release-diffs worker's name for a pair the parent state found in the ledger. */
const diffPairOf = ({ from, to }: PublishedPair): DiffPair => ({
  name: to.name,
  from: from.version,
  to: to.version,
});

// SAFETY: the url sets the layout param, a string.
const layoutParamOf = (trans: Transition) =>
  (trans.params() as { layout: string }).layout;

/** The R2 layout the url names, or a `NotInLedger` rejection for one this build doesn't serve; the release-diffs worker checks it again. */
const layoutOf = (trans: Transition): string => {
  const layout = layoutParamOf(trans);

  if (layout !== LAYOUT) throw new NotInLedger(`no ${layout} layout`);

  return layout;
};

// SAFETY: the url sets the preset param, a string.
const presetParamOf = (trans: Transition) =>
  (trans.params() as { preset: string }).preset;

/** The preset the url names, or a `NotInLedger` rejection for an unknown one. */
const presetOf = (trans: Transition): FileFilter => {
  const preset = presetParamOf(trans);
  const filter = FILE_FILTERS.find((candidate) => candidate === preset);

  if (!filter) throw new NotInLedger(`no ${preset} preset`);

  return filter;
};

const patchFilename = ({ from, to }: PublishedPair): string =>
  `${to.name.replace('/', '-')}-${from.version}...${to.version}.patch`;

/** The pages that show notes; the redirects and data routes below the package never read them. */
const SHOWS_NOTES = new Set([
  'releases.package',
  'releases.package.version',
  'releases.package.compare',
]);

const notesResolve = (notes: NotesReader) => ({
  token: 'notes',
  deps: ['$transition$'],
  resolveFn: (trans: Transition): Promise<ReleaseNotes> =>
    SHOWS_NOTES.has(trans.to().name ?? '')
      ? notes(paramsOf(trans).pkg)
      : Promise.resolve({}),
});

/** The recent list's length: the state's param when it is a positive integer, the default otherwise. */
const RecentParam = v.fallback(
  v.pipe(v.number(), v.integer(), v.minValue(1)),
  DEFAULT_RECENT,
);

/** The index alone lists recent releases; the pages below it never read them. */
const recentResolve = (ledger: LedgerReader) => ({
  token: 'recent',
  deps: ['$transition$'],
  resolveFn: (trans: Transition): Promise<LedgerVersion[] | null> =>
    trans.to().name === 'releases'
      ? recentOf(ledger)({
          limit: v.parse(RecentParam, trans.params()[RECENT_PARAM]),
        })
      : Promise.resolve(null),
});

const packagePath = (name: string): string =>
  `${RELEASES_MOUNT}/${encodeURIComponent(name)}/`;

const linked = (href: string | null): Link | undefined =>
  href === null ? undefined : { href };

/** How long a reader waits before reading an unfinished release again. */
const UNFINISHED_RETRY_SECONDS = 30;

/** Whether a status is a publish still under way, whose answer is about to change and is not kept. A status this build does not know promises no change. */
const UNDER_WAY = {
  conflict: false,
  untagged: true,
  tagged: true,
  published: true,
  released: false,
} as const satisfies Record<Status, boolean>;

/** `releases.package.version` as JSON: the row through the ledger's mapper, with the links the page shows. */
const versionRepresentation = ({
  resolves: { release, distTags, publishRun },
  headers,
}: RepresentationContext<
  ResolvesOf['releases.package.version']
>): UnlinkedVersionDocument => {
  // The page shows only a run it can link, so the document names no other.
  const run = publishRun && publishRunUrl(publishRun);

  const underWay = UNDER_WAY[release.status];
  const unread = distTags === UNREAD_DIST_TAGS;

  // An answer about to change, or one missing a read, is not kept.
  if (underWay || unread) headers.set('Cache-Control', 'no-store');

  if (underWay) headers.set('Retry-After', String(UNFINISHED_RETRY_SECONDS));

  return versionDocument(
    {
      release,
      distTags: unread ? null : (distTags.get(release.version) ?? []),
      publishRun: run ? publishRun : null,
    },
    {
      package: { href: packagePath(release.name) },
      github: linked(releaseUrl(release)),
      npm: linked(npmVersionUrl(release)),
      tag: linked(tagUrl(release)),
      'publish-run': linked(run),
    },
  );
};

const attach = (
  ledger: LedgerReader,
  diffs: ReleaseDiffs,
  notes: NotesReader,
): Attached => ({
  releases: {
    component: ReleasesView,
    resolve: [
      { token: 'packages', resolveFn: packagesOf(ledger) },
      recentResolve(ledger),
    ],
  },
  'releases.sitemap': {
    resolve: [
      { token: 'sitemap', deps: ['packages'], resolveFn: sitemapOf(ledger) },
    ],
    cacheKey: urlKey,
  },
  'releases.package': {
    component: PackageView,
    resolve: [
      {
        token: 'versions',
        deps: ['$transition$'],
        resolveFn: (trans: Transition) => versionsOf(ledger)(paramsOf(trans)),
      },
      notesResolve(notes),
      distTagsResolve(ledger),
    ],
  },
  'releases.package.latest': { resolve: [latestResolve(ledger)] },
  'releases.package.tag': {
    resolve: [
      {
        token: 'tagged',
        deps: ['$transition$'],
        resolveFn: (trans: Transition) => taggedOf(ledger)(paramsOf(trans)),
      },
    ],
  },
  'releases.package.diff': {
    resolve: [
      {
        token: 'compare',
        deps: ['versions', '$transition$'],
        resolveFn: (versions: LedgerVersion[], trans: Transition) =>
          compareIn(versions, diffParamsOf(trans)),
      },
    ],
  },
  'releases.package.compare': {
    component: CompareView,
    redirectTo: (trans: Transition) => {
      const { from, to } = diffParamsOf(trans);

      return isReversed(from, to)
        ? trans.targetState().withParams({ from: to, to: from })
        : undefined;
    },
    resolve: [
      {
        token: 'pair',
        deps: ['versions', '$transition$'],
        resolveFn: (versions: LedgerVersion[], trans: Transition) =>
          publishedPairIn(versions, diffParamsOf(trans)),
      },
    ],
  },
  'releases.package.compare.index': {
    resolve: [
      { token: 'layout', deps: ['$transition$'], resolveFn: layoutOf },
      {
        token: 'index',
        deps: ['pair', 'layout'],
        resolveFn: (pair: PublishedPair, layout: string) =>
          diffs.index(diffPairOf(pair), layout),
      },
    ],
    cacheKey: urlKey,
  },
  'releases.package.compare.files': {
    resolve: [
      { token: 'layout', deps: ['$transition$'], resolveFn: layoutOf },
      { token: 'preset', deps: ['$transition$'], resolveFn: presetOf },
      {
        token: 'files',
        deps: ['pair', 'preset', 'layout'],
        resolveFn: (pair: PublishedPair, preset: FileFilter, layout: string) =>
          diffs.files(diffPairOf(pair), preset, layout),
      },
    ],
    cacheKey: urlKey,
  },
  'releases.package.compare.patch': {
    resolve: [
      { token: 'layout', deps: ['$transition$'], resolveFn: layoutOf },
      {
        token: 'patch',
        deps: ['pair', 'layout'],
        resolveFn: (pair: PublishedPair, layout: string) =>
          diffs.patch(diffPairOf(pair), layout),
      },
    ],
    cacheKey: urlKey,
  },
  'releases.package.version': {
    component: VersionView,
    representations: { 'application/json': versionRepresentation },
    resolve: [
      {
        token: 'release',
        deps: ['versions', '$transition$'],
        resolveFn: (versions: LedgerVersion[], trans: Transition) =>
          versionIn(versions, paramsOf(trans)),
      },
      {
        token: 'latest',
        deps: ['$transition$'],
        resolveFn: (trans: Transition) =>
          ledger.tagged(paramsOf(trans).pkg, 'latest'),
      },
      {
        token: 'publishRun',
        deps: ['$transition$'],
        resolveFn: (trans: Transition) => publishRunOf(ledger)(paramsOf(trans)),
      },
    ],
  },
  githubRelease: { resolve: [latestResolve(ledger)], cacheKey: urlKey },
  notFound: { component: NotFoundView },
});

/** Each response state's answer, bound by name. */
export const releaseResponses = {
  'releases.sitemap': ({ resolves, request }) =>
    new Response(sitemapXml(new URL(request.url).origin, resolves.sitemap), {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      },
    }),
  'releases.package.latest': ({ resolves, request }) =>
    found(
      mergeSearch(versionPath(resolves.latest), new URL(request.url).search),
    ),
  'releases.package.tag': ({ resolves, request }) =>
    found(
      mergeSearch(versionPath(resolves.tagged), new URL(request.url).search),
    ),
  // The search only names the pair, which the target spells in its own url.
  'releases.package.diff': ({ resolves }) => found(resolves.compare),
  'releases.package.compare.index': ({ resolves }) =>
    data(JSON.stringify(resolves.index), 'application/json'),
  'releases.package.compare.files': ({ resolves }) =>
    data(resolves.files, PATCH_TYPE),
  'releases.package.compare.patch': ({ resolves }) =>
    data(resolves.patch, PATCH_TYPE, {
      'Content-Disposition': `attachment; filename="${patchFilename(resolves.pair)}"`,
    }),
  githubRelease: ({ resolves, request }) =>
    found(
      releaseUrl(resolves.latest) ??
        mergeSearch(versionPath(resolves.latest), new URL(request.url).search),
      FRESH_MS / 1000,
    ),
} satisfies ResponseHandlers<Route, ResolvesOf>;

/** The states of the tree at `mount` for one request, reading `ledger`, the package, version and compare pages' `notes` and, for the diff page's data, `diffs`. */
export const releaseStates = (
  mount: string,
  ledger: LedgerReader,
  diffs: ReleaseDiffs,
  notes: NotesReader,
): ReleaseState[] => {
  const attached = attach(ledger, diffs, notes);
  const routes = mount === GH_MOUNT ? ghRoutes : releaseRoutes;

  return routes.map((route) => ({ ...route, ...attached[route.name] }));
};
