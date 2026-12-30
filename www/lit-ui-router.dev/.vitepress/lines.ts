// Shared by the theme and the snapshot build: no node, DOM or vitepress imports.
import { PACKAGES } from '../catalog/packages.ts';
import {
  BUNDLED_MANIFEST,
  type DocsVersion,
  lineMajor,
  menuVersions,
  packageLines,
  type VersionManifest,
} from './versions.ts';

/** The package whose major the guides, the tutorial and the introduction follow under `/vN/`. */
export const ROUTER_PACKAGE = 'lit-ui-router';

const PACKAGE_NAMES: ReadonlySet<string> = new Set(
  PACKAGES.map(({ name }) => name),
);

/** URL spaces with one live copy and no lines: the site page, the release pages and their search stubs. */
export const UNVERSIONED = [
  '/site/',
  '/releases/',
  '/package-releases/',
] as const;

/** Where a URL path sits among the docs lines. */
export interface Place {
  /** True for a page with no versions; the rest then describes nothing. */
  unversioned: boolean;
  /** The site-wide line whose prefix holds the path. */
  siteLine?: DocsVersion;
  /** The package whose page or reference this is. */
  package?: string;
  /** The package line the path is on. */
  packageLine?: string;
  /** The page's unversioned path without its leading slash: `reference/ui-router-server/vite/`. */
  page: string;
}

/** What a menu entry points at. */
export type LineTarget =
  | { kind: 'main' }
  | { kind: 'site'; line: DocsVersion }
  | { kind: 'package'; package: string; line: string };

// A line owns every path under its package page, so a miss there is still the package's.
const PACKAGE_PAGE = /^packages\/([^/]+)(?:\/(v\d+)(?:\/.*)?)?\/?$/;

// A line segment is `v<major>`, so no reference entry point may take that name.
const REFERENCE_PAGE = /^reference\/([^/]+)(?:\/(v\d+))?(?:\/(.*))?$/;

// Hubs and indexes here describe packages that version on their own, so the router's major says nothing about them.
const PER_PACKAGE = /^(?:packages|reference)(?:\/|$)/;

/** Locates a root-absolute URL path: its site-wide line, and its package and package line when it is a package's page. */
export function locate(manifest: VersionManifest, path: string): Place {
  const siteLine = manifest.others.find(
    (other) => path.startsWith(other.path) || `${path}/` === other.path,
  );

  const inner = `/${path.slice(siteLine ? siteLine.path.length : 1)}`;
  const page = inner.slice(1);

  const unversioned = UNVERSIONED.some(
    (space) => inner.startsWith(space) || `${inner}/` === space,
  );

  const base = { unversioned, ...(siteLine && { siteLine }) };
  const ofPackage = PACKAGE_PAGE.exec(page);
  const ofReference = REFERENCE_PAGE.exec(page);
  const [, name, packageLine] = ofPackage ?? ofReference ?? [];

  if (unversioned || !name || !PACKAGE_NAMES.has(name))
    return { ...base, page };

  return {
    ...base,
    package: name,
    ...(packageLine && { packageLine }),
    page: ofPackage
      ? `packages/${name}`
      : `reference/${name}/${ofReference?.[3] ?? ''}`,
  };
}

/** A package's own page on one of its lines. */
export const linePackagePage = (name: string, line: string): string =>
  `/packages/${name}/${line}`;

/** The same page at the target; undefined when the page has no versions or belongs to no package the target line is of. */
export function pageAt(place: Place, target: LineTarget): string | undefined {
  if (place.unversioned) return undefined;

  if (target.kind === 'main') return `/${place.page}`;

  if (target.kind === 'site') return `${target.line.path}${place.page}`;

  if (place.package !== target.package) return undefined;

  const stem = `reference/${target.package}/`;

  return place.page.startsWith(stem)
    ? `/${stem}${target.line}/${place.page.slice(stem.length)}`
    : linePackagePage(target.package, target.line);
}

/** Where a target sends a page it has no copy of: the line's package page, or the site-wide line's home. */
export function homeOf(place: Place, target: LineTarget): string {
  if (target.kind === 'package')
    return linePackagePage(target.package, target.line);

  if (target.kind === 'site') return target.line.path;

  return place.package ? `/packages/${place.package}` : '/';
}

/** The versions a breaking change ends: a major, or a minor in 0.x. */
const seriesOf = (version: string): string | undefined =>
  /^0\.\d+|^\d+/.exec(version)?.[0];

/** The packages with a breaking change on `main` and not on npm, each with the line of its latest release; `versions` are this checkout's. */
export const aheadLines = (
  manifest: VersionManifest,
  versions: Readonly<Record<string, string | undefined>>,
): Record<string, string> =>
  Object.fromEntries(
    Object.keys(manifest.packages).flatMap((name) => {
      const [line] = packageLines(manifest, name);

      // The release PR moves the version, which ends the notice before anyone clears the flag.
      return line?.mainAhead &&
        seriesOf(versions[name] ?? '') === seriesOf(lineVersion(line))
        ? [[name, line.id] as const]
        : [];
    }),
  );

/** What the notice of an unreleased breaking change says of a page, and the same page on the released line. */
export interface AheadNotice {
  package: string;
  label: string;
  href: string;
  fallback: string;
}

/** The notice for an unversioned page of a package `unreleased` names; undefined on every other page. */
export function aheadNotice(
  manifest: VersionManifest,
  unreleased: Readonly<Record<string, string>>,
  path: string,
): AheadNotice | undefined {
  const place = locate(manifest, path);
  const { package: name, packageLine, siteLine } = place;

  if (!name || packageLine || siteLine || !Object.hasOwn(unreleased, name))
    return undefined;

  const line = unreleased[name] ?? '';
  const target: LineTarget = { kind: 'package', package: name, line };
  const fallback = homeOf(place, target);

  return {
    package: name,
    label: lineLabel(line),
    href: pageAt(place, target) ?? fallback,
    fallback,
  };
}

/** The package line a build holds, as its theme config carries it. */
export interface DocsLine {
  package: string;
  /** The line's URL segment: `v1`. */
  id: string;
  /** The release tag it was baked from. */
  tag: string;
  /** The router's major at that tag. */
  router: number;
}

/** The exact version a line was baked from. */
export const lineVersion = ({ tag }: Pick<DocsLine, 'tag'>): string =>
  tag.slice(tag.lastIndexOf('@') + 1);

/** Where a link out of a line goes: the site-wide docs of the router's major at the line's tag, else the unversioned docs. */
export const exitBase = (
  { router }: DocsLine,
  manifest: VersionManifest = BUNDLED_MANIFEST,
): string =>
  manifest.others.find(({ id }) => id === `v${router}`)?.path ??
  manifest.current.path;

/** A package line's label: `v0` is `0.x`. */
export const lineLabel = (id: string): string => `${lineMajor(id)}.x`;

export interface MenuEntry {
  label: string;
  /** The same page at the entry's target. */
  href: string;
  /** Where to go when the target has no such page. */
  fallback: string;
  /** True for the entry the page is on. */
  current: boolean;
}

/** A page's version menu: the label of the line it is on, and its entries. */
export interface VersionMenu {
  label: string;
  entries: MenuEntry[];
  /** The page's package, when it has a line. */
  linedPackage?: string;
}

interface Candidate {
  target: LineTarget;
  label: string;
  current: boolean;
}

/** The targets a place offers: the unversioned docs, the package's lines, and the site-wide lines where the router's major applies. */
function candidates(manifest: VersionManifest, place: Place): Candidate[] {
  const { package: name, packageLine, page, siteLine } = place;
  const lines = name ? packageLines(manifest, name) : [];
  const site = menuVersions(manifest).slice(1);

  // A site-wide line also covers the router's own pages, until the router has a line of that major.
  const followsRouter = name
    ? name === ROUTER_PACKAGE
    : !PER_PACKAGE.test(page);

  const siteWide =
    followsRouter || siteLine
      ? site.filter((line) => lines.every(({ id }) => id !== line.id))
      : [];

  return [
    {
      target: { kind: 'main' },
      label: manifest.current.label,
      current: !packageLine && !siteLine,
    },
    ...lines.map(({ id }): Candidate => ({
      target: { kind: 'package', package: name ?? '', line: id },
      label: lineLabel(id),
      current: id === packageLine,
    })),
    ...siteWide.map((line): Candidate => ({
      target: { kind: 'site', line },
      label: line.label,
      current: !packageLine && line.id === siteLine?.id,
    })),
  ];
}

/**
 * The version menu for a page: the unversioned docs first, then the lines that hold a copy of it.
 * `notFound` sends every entry to its fallback, since a missing page has no counterpart.
 */
export function versionMenu(
  manifest: VersionManifest,
  path: string,
  notFound = false,
): VersionMenu {
  const place = locate(manifest, path);

  const entries = place.unversioned
    ? []
    : candidates(manifest, place).map(({ target, label, current }) => {
        const fallback = homeOf(place, target);

        return {
          label,
          href: notFound ? fallback : (pageAt(place, target) ?? fallback),
          fallback,
          current,
        };
      });

  const label =
    entries.find(({ current }) => current)?.label ??
    (place.packageLine
      ? lineLabel(place.packageLine)
      : (place.siteLine?.label ?? manifest.current.label));

  const { package: name } = place;

  return {
    label,
    entries,
    ...(name &&
      packageLines(manifest, name).length > 0 && { linedPackage: name }),
  };
}
