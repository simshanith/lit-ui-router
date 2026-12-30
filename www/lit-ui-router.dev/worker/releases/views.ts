// The routed views; each parent draws its own page at its own url and its child's view below it.
import type { UIRouter } from '@uirouter/core';
import { html, nothing } from 'lit';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import type { TemplateResult } from 'lit';
import type { RoutedLitTemplate, UIRouterLit } from 'lit-ui-router/pure';
import { uiViewSlot } from 'lit-ui-router-ssr/client';
import * as v from 'valibot';
import major from 'semver/functions/major.js';
import { LAYOUT } from '@www/release-diffs.lit-ui-router.dev/layout';

import {
  isPackageName,
  type PackageName,
  packagePagePath,
  PACKAGES,
  ROLES,
} from '../../catalog/packages.ts';
import { API_REFERENCES } from '../../catalog/references.ts';
import { SNAPSHOT_LINES } from '../snapshot.ts';
import {
  adjacentIn,
  type DistTags,
  isOlderThan,
  isStable,
  pickerPair,
  prereleaseKind,
  previousIn,
} from './ledger.ts';
import type {
  LedgerPackage,
  LedgerVersion,
  PublishedPair,
  PublishRun,
} from './ledger.ts';
import {
  type Line,
  lineAnchor,
  linesOf,
  PRERELEASES_PARAM,
  type PrereleaseView,
  PrereleasesParam,
} from './lines.ts';
import type { ReleaseNote, ReleaseNotes } from './notes.ts';
import { DEFAULT_RECENT, RELEASES_MOUNT } from './routes.ts';

export const REPOSITORY = 'https://github.com/simshanith/lit-ui-router';

const uiView = (): TemplateResult => html`<ui-view>${uiViewSlot()}</ui-view>`;

const dateFormat = new Intl.DateTimeFormat('en', {
  dateStyle: 'medium',
  timeZone: 'UTC',
});

const date = (iso: string | null): TemplateResult | string =>
  iso === null
    ? '—'
    : html`<time datetime=${iso}>${dateFormat.format(new Date(iso))}</time>`;

/** A row's GitHub release page; only GitHub's own release pages count. */
export const releaseUrl = (row: LedgerVersion): string | null =>
  row.gh_url?.startsWith(`${REPOSITORY}/releases/`) ? row.gh_url : null;

const tagOf = ({ name, version }: LedgerVersion): string =>
  `${name}@${version}`;

/** A version's git tag on GitHub, as the version page links it, or null while the ledger records no tag. */
export const tagUrl = (row: LedgerVersion): string | null =>
  row.git_sha === null
    ? null
    : `${REPOSITORY}/tree/${encodeURIComponent(tagOf(row))}`;

/** A version's page on npm, or null for one npm lacks. */
export const npmVersionUrl = (row: LedgerVersion): string | null =>
  row.npm_integrity === null
    ? null
    : `https://www.npmjs.com/package/${row.name}/v/${row.version}`;

/** DiffsHub's compare between two tagged versions; it mirrors GitHub's compare url. */
export const diffUrl = (
  from: LedgerVersion,
  to: LedgerVersion,
): string | null =>
  from.git_sha === null || to.git_sha === null
    ? null
    : `${REPOSITORY.replace('//github.com/', '//diffshub.com/')}/compare/${encodeURIComponent(tagOf(from))}...${encodeURIComponent(tagOf(to))}`;

/** This site's diff of the files two versions published to npm. */
export const filesDiffPath = (
  from: LedgerVersion,
  to: LedgerVersion,
): string | null =>
  from.npm_integrity === null || to.npm_integrity === null
    ? null
    : `${RELEASES_MOUNT}/${encodeURIComponent(from.name)}/diff/${encodeURIComponent(from.version)}...${encodeURIComponent(to.version)}/`;

// Lucide's chevron-down: a <select> takes no pseudo-element, so the caret is a sibling.
const caret = html`<svg
  aria-hidden="true"
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="2"
  stroke-linecap="round"
  stroke-linejoin="round"
>
  <path d="m6 9 6 6 6-6" />
</svg>`;

const diff = (
  versions: readonly LedgerVersion[],
  row: LedgerVersion,
  compare = diffUrl,
): TemplateResult | null => {
  const previous = previousIn(versions, row);
  const url = previous && compare(previous, row);

  return previous && url
    ? html`<a href=${url}
        ><span class="visually-hidden">Diff</span> from ${previous.version}
        <span class="visually-hidden">to ${row.version}</span></a
      >`
    : null;
};

const githubRelease = (row: LedgerVersion): TemplateResult | string => {
  const url = releaseUrl(row);

  return url
    ? html`<a href=${url}
        >GitHub release
        <span class="visually-hidden">for ${row.name}@${row.version}</span></a
      >`
    : 'None recorded';
};

const isLeaf = (router: UIRouter, state: string): boolean =>
  router.globals.current.name === state;

const crumbs = (
  router: UIRouter,
  trail: readonly { label: string; href?: string }[],
): TemplateResult =>
  html`<nav aria-label="Breadcrumb">
    <ol class="crumbs">
      <li><a href=${router.stateService.href('releases')}>Releases</a></li>
      ${trail.map(({ label, href: to }) =>
        to
          ? html`<li><a href=${to}>${label}</a></li>`
          : html`<li><span aria-current="page">${label}</span></li>`,
      )}
    </ol>
  </nav>`;

/** A role's packages on the index, in catalog order. */
interface PackageGroup {
  id: string;
  label: string;
  packages: LedgerPackage[];
}

/** The ledger's packages under the catalog's roles; a package the catalog lacks lands in a final Other group. */
const byRole = (packages: readonly LedgerPackage[]): PackageGroup[] => {
  const recorded = new Map(packages.map((row) => [row.name, row]));
  const cataloged = new Set<string>(PACKAGES.map(({ name }) => name));

  return [
    ...ROLES.map(({ id, label }) => ({
      id,
      label,
      packages: PACKAGES.flatMap(({ name, role }) => {
        const row = role === id ? recorded.get(name) : undefined;

        return row ? [row] : [];
      }),
    })),
    {
      id: 'other',
      label: 'Other',
      packages: packages.filter(({ name }) => !cataloged.has(name)),
    },
  ].filter((group) => group.packages.length > 0);
};

const packageRow = (
  router: UIRouter,
  { name: pkg, latest: row }: LedgerPackage,
): TemplateResult =>
  html`<tr>
    <th scope="row">
      <a href=${router.stateService.href('releases.package', { pkg })}
        >${pkg}</a
      >
    </th>
    <td>
      ${
        row
          ? html`<a
              href=${router.stateService.href('releases.package.version', {
                pkg,
                version: row.version,
              })}
              ><span class="visually-hidden">${pkg}@</span>${row.version}</a
            >`
          : 'None recorded'
      }
    </td>
    <td>${date(row?.npm_published_at ?? null)}</td>
  </tr>`;

const recentRow = (router: UIRouter, row: LedgerVersion): TemplateResult =>
  html`<li>
    <a href=${versionHref(router, row)}
      ><span class="recent-package">${row.name}</span>
      <span class="recent-version">${row.version}</span></a
    >
    ${date(row.npm_published_at)}
  </li>`;

/**
 * The `releases` state's recent list: the newest stable releases across packages, newest first, as
 * many as the state's `recent` param asked for. Each row links its version page. Renders nothing
 * while the ledger cannot list them. It reads only its own resolve, so it renders on its own too.
 */
export const RecentReleasesView: RoutedLitTemplate<{
  recent: readonly LedgerVersion[] | null;
}> = ({ router, resolves: { recent } }) =>
  recent === null || recent.length === 0
    ? html``
    : html`<section class="recent" aria-labelledby="recent">
        <h2 id="recent">Recent releases</h2>
        <ol>
          ${recent.map((row) => recentRow(router, row))}
        </ol>
      </section>`;

// Keyed by the default, so a new one fails typecheck until the intro has its word.
const RECENT_COUNT = { 10: 'ten' } satisfies Record<
  typeof DEFAULT_RECENT,
  string
>;

const indexPage = (
  router: UIRouter,
  packages: readonly LedgerPackage[],
  recent: TemplateResult,
): TemplateResult => html`
  <h1>Releases</h1>
  <p>
    The ${RECENT_COUNT[DEFAULT_RECENT]} most recent stable releases, then the
    latest stable release of each package, grouped by role. Each package's
    releases page lists every version, with notes for each stable release.
  </p>
  ${recent}
  ${byRole(packages).map(
    ({ id, label, packages: group }) => html`
      <h2 id=${id}>${label}</h2>
      <div class="table">
        <table class="by-role" aria-labelledby=${id}>
          <thead>
            <tr>
              <th scope="col">Package</th>
              <th scope="col">Latest</th>
              <th scope="col">Published</th>
            </tr>
          </thead>
          <tbody>
            ${group.map((row) => packageRow(router, row))}
          </tbody>
        </table>
      </div>
    `,
  )}
`;

/** `releases`: the newest stable releases across packages, then every package with its latest stable release. */
export const ReleasesView: RoutedLitTemplate<{
  packages: readonly LedgerPackage[];
  recent: readonly LedgerVersion[] | null;
}> = (props) =>
  isLeaf(props.router, 'releases')
    ? indexPage(
        props.router,
        props.resolves.packages,
        RecentReleasesView(props),
      )
    : uiView();

const versionOptions = (
  versions: readonly LedgerVersion[],
  selected: LedgerVersion | undefined,
): TemplateResult[] =>
  versions.map(
    ({ version }) =>
      html`<option value=${version} ?selected=${version === selected?.version}>
        ${version}
      </option>`,
  );

/** The form `releases.package.diff` answers, starting on `pickerPair`. */
const compareForm = (
  router: UIRouter,
  pkg: string,
  versions: readonly LedgerVersion[],
): TemplateResult | typeof nothing => {
  const { from, to } = pickerPair(versions);

  return versions.length < 2
    ? nothing
    : html`<form
        class="compare"
        method="get"
        action=${router.stateService.href(
          'releases.package.diff',
          { pkg },
          { inherit: false },
        )}
        aria-label="Compare two versions"
        target="_blank"
        rel="noopener"
      >
        <label
          >From
          <span class="select"
            ><select name="from">
              ${versionOptions(versions, from)}</select
            >${caret}</span
          ></label
        >
        <label
          >To
          <span class="select"
            ><select name="to">
              ${versionOptions(versions, to)}</select
            >${caret}</span
          ></label
        >
        <fieldset>
          <legend>Diff</legend>
          <label
            ><input type="radio" name="via" value="files" checked /> Published
            files</label
          >
          <label
            ><input type="radio" name="via" value="diffshub" /> Git source on
            DiffsHub</label
          >
        </fieldset>
        <button type="submit">
          Compare <span class="visually-hidden">(opens in a new tab)</span>
        </button>
      </form>`;
};

/**
 * A version's notes as the build rendered them from its CHANGELOG.md section.
 * The HTML is the repository's own release notes, rendered from Markdown at
 * build time and read from this deployment's static assets, so no request
 * input reaches it. As static markup, lit caches its template per isolate, so
 * a section is parsed once rather than on every request.
 */
const notesBody = (note: ReleaseNote, notesHtml = note.html): TemplateResult =>
  staticHtml`<div class="notes">${unsafeStatic(notesHtml)}</div>`;

/** Notes one heading level deeper, under a version heading that sits under its line's; the build escapes every `<` outside a tag. */
const deeper = (notesHtml: string): string =>
  notesHtml.replace(
    /<(\/?)h([1-5])(?=[\s>])/g,
    (_tag, close: string, level: string) => `<${close}h${Number(level) + 1}`,
  );

const anchorOf = (version: string): string => `v${version}`;

// Not inherited, so a version page's url never carries the package page's view.
const versionHref = (router: UIRouter, row: LedgerVersion): string =>
  router.stateService.href(
    'releases.package.version',
    { pkg: row.name, version: row.version },
    { inherit: false },
  );

/** A release page link and the DiffsHub diff from the previous version, unless the body already ends with its own. */
const releaseLinks = (
  router: UIRouter,
  versions: readonly LedgerVersion[],
  row: LedgerVersion,
  note: ReleaseNote,
): TemplateResult | typeof nothing => {
  const href = versionHref(router, row);

  if (note.html.includes(`href="${href}"`)) return nothing;

  const previous = previousIn(versions, row);
  const source = previous && diffUrl(previous, row);

  return html` ·
    <a href=${href} aria-label=${`Release page for ${row.version}`}
      >Release page</a
    >${
      previous && source
        ? html` ·
            <a
              href=${source}
              aria-label=${`Diff from ${previous.version} to ${row.version}`}
              >Diff from ${previous.version}</a
            >`
        : nothing
    }`;
};

/** The label beside a version whose notes carry a breaking-change heading, linking that heading. */
const breakingMark = (note: ReleaseNote): TemplateResult | typeof nothing =>
  note.breaking
    ? html` <a class="tag breaking" href=${`#${note.breaking}`}
        >Breaking <span class="visually-hidden">changes</span></a
      >`
    : nothing;

/** The npm dist-tags pointing at a version, each a text label. */
const distTagLabels = (
  tags: DistTags,
  { version }: LedgerVersion,
): TemplateResult[] =>
  (tags.get(version) ?? []).map(
    (tag) =>
      html`<span class="tag"
          ><span class="visually-hidden">npm dist-tag </span>${tag}</span
        >${' '}`,
  );

/** A version with notes: its heading, dist-tags, date, links and notes. */
const releaseEntry = (
  router: UIRouter,
  versions: readonly LedgerVersion[],
  row: LedgerVersion,
  note: ReleaseNote,
  tags: DistTags,
): TemplateResult =>
  html`<article class="release" aria-labelledby=${anchorOf(row.version)}>
    <h3 id=${anchorOf(row.version)}>${row.version}${breakingMark(note)}</h3>
    <p class="release-meta">
      ${distTagLabels(tags, row)}${date(row.npm_published_at ?? note.date)}${releaseLinks(
        router,
        versions,
        row,
        note,
      )}
    </p>
    ${notesBody(note, deeper(note.html))}
  </article>`;

/** A version without notes, a prerelease or canary among them: one line linking its release page. */
const versionLine = (
  router: UIRouter,
  row: LedgerVersion,
  tags: DistTags,
): TemplateResult =>
  html`<li id=${anchorOf(row.version)}>
    <a href=${versionHref(router, row)}
      ><span class="visually-hidden">${row.name}@</span>${row.version}</a
    >${
      isStable(row.version)
        ? nothing
        : html` <span class="tag">prerelease</span>`
    }
    ${distTagLabels(tags, row)}${date(row.npm_published_at)}${
      releaseUrl(row) ? html` ${githubRelease(row)}` : nothing
    }
  </li>`;

type Entry =
  | { kind: 'notes'; row: LedgerVersion; note: ReleaseNote }
  | { kind: 'lines'; rows: LedgerVersion[] };

/** The versions in order, each run of versions without notes grouped as one list. */
const entriesOf = (
  versions: readonly LedgerVersion[],
  notes: ReleaseNotes,
): Entry[] =>
  versions.reduce<Entry[]>((entries, row) => {
    const note = notes[row.version];
    const last = entries.at(-1);

    if (note) entries.push({ kind: 'notes', row, note });
    else if (last?.kind === 'lines') last.rows.push(row);
    else entries.push({ kind: 'lines', rows: [row] });

    return entries;
  }, []);

/** The lines on the page, as in-page links. */
const outline = (
  lines: readonly Line<LedgerVersion>[],
): TemplateResult | typeof nothing =>
  lines.length < 2
    ? nothing
    : html`<nav class="outline" aria-label="Versions">
        <ol>
          ${lines.map(
            ({ name }) =>
              html`<li><a href=${`#${lineAnchor(name)}`}>${name}</a></li>`,
          )}
        </ol>
      </nav>`;

const plural = (count: number, noun: string): string =>
  `${count} ${noun}${count === 1 ? '' : 's'}`;

/** How many prereleases the view hides or shows, and the one link that flips it. */
const prereleaseToggle = (
  router: UIRouter,
  pkg: string,
  view: PrereleaseView,
  count: number,
): TemplateResult | typeof nothing => {
  if (count === 0) return nothing;

  const shown = view === 'show';

  const href = router.stateService.href('releases.package', {
    pkg,
    [PRERELEASES_PARAM]: shown ? 'hide' : 'show',
  });

  return html`<p class="prereleases">
    ${
      shown
        ? html`Showing ${plural(count, 'prerelease')}.
            <a href=${href}>Hide prereleases</a>`
        : html`${plural(count, 'prerelease')} hidden.
            <a href=${href}>Show prereleases</a>`
    }
  </p>`;
};

const NO_TAGS: DistTags = new Map();

/** Versions in order, as notes or one-line rows. */
const entryList = (
  router: UIRouter,
  versions: readonly LedgerVersion[],
  rows: readonly LedgerVersion[],
  notes: ReleaseNotes,
  tags: DistTags = NO_TAGS,
): TemplateResult[] =>
  entriesOf(rows, notes).map((entry) =>
    entry.kind === 'notes'
      ? releaseEntry(router, versions, entry.row, entry.note, tags)
      : html`<ul class="version-lines">
          ${entry.rows.map((row) => versionLine(router, row, tags))}
        </ul>`,
  );

/** One minor line: its heading, then its versions as notes or one-line rows. */
const lineSection = (
  router: UIRouter,
  versions: readonly LedgerVersion[],
  notes: ReleaseNotes,
  { name, rows }: Line<LedgerVersion>,
  tags: DistTags,
): TemplateResult =>
  html`<section class="line" aria-labelledby=${lineAnchor(name)}>
    <h2 id=${lineAnchor(name)}>${name}</h2>
    ${entryList(router, versions, rows, notes, tags)}
  </section>`;

const npmPage = (pkg: string): TemplateResult =>
  html`<a href=${`https://www.npmjs.com/package/${pkg}`}>${pkg} on npm</a>`;

/** Where else the package lives: its docs page, for a package the catalog lists, and its npm page. */
const elsewhere = (pkg: string): TemplateResult =>
  isPackageName(pkg)
    ? html`Its docs start at the
        <a href=${packagePagePath(pkg)}>${pkg} package page</a>, and its npm
        page is ${npmPage(pkg)}.`
    : html`Its npm page is ${npmPage(pkg)}.`;

const packagePage = (
  router: UIRouter,
  pkg: string,
  versions: readonly LedgerVersion[],
  notes: ReleaseNotes,
  view: PrereleaseView,
  tags: DistTags,
): TemplateResult => {
  const stable = versions.filter((row) => isStable(row.version));
  const lines = linesOf(view === 'show' ? versions : stable);

  return html`
    ${crumbs(router, [{ label: pkg }])}
    <h1>${pkg}</h1>
    <p>
      Every version of <code>${pkg}</code> the release ledger records, newest
      first and grouped by minor, with the release notes of each stable release.
      Prereleases, canaries among them, stay folded away until shown.
    </p>
    <p>${elsewhere(pkg)}</p>
    ${compareForm(router, pkg, versions)}
    ${prereleaseToggle(router, pkg, view, versions.length - stable.length)}
    ${outline(lines)}
    ${lines.map((line) => lineSection(router, versions, notes, line, tags))}
  `;
};

/** `releases.package`: one package's versions, newest first, by minor line; prereleases show when the url asks. */
export const PackageView: RoutedLitTemplate<{
  versions: LedgerVersion[];
  notes: ReleaseNotes;
  distTags: DistTags;
}> = ({ router, resolves, transition }) => {
  if (!isLeaf(router, 'releases.package')) return uiView();

  const params = transition?.params() ?? {};

  return packagePage(
    router,
    String(params.pkg),
    resolves.versions,
    resolves.notes,
    v.parse(PrereleasesParam, params[PRERELEASES_PARAM]),
    resolves.distTags,
  );
};

/** A run's page on GitHub at the attempt that published, or null for a run outside this repository or an id that is not one. */
export const publishRunUrl = (run: PublishRun): string | null =>
  `https://github.com/${run.repository}` === REPOSITORY &&
  /^\d+$/.test(run.run_id) &&
  Number.isInteger(run.run_attempt) &&
  run.run_attempt > 0
    ? `${REPOSITORY}/actions/runs/${run.run_id}/attempts/${run.run_attempt}`
    : null;

/** The workflow file a `job_workflow_ref` names. */
const workflowOf = (ref: string): string =>
  ref.split('@', 1)[0]?.split('/').at(-1) ?? '';

/** The run that published the version; a version no run claimed has no row. */
const runFacts = (run: PublishRun | null): TemplateResult | typeof nothing => {
  const url = run && publishRunUrl(run);

  if (!run || !url) return nothing;

  return html`<dt id="run">Published by</dt>
    <dd>
      <a href=${url}
        ><code>${workflowOf(run.job_workflow_ref)}</code> run ${run.run_id}</a
      >${run.run_attempt > 1 ? html`, attempt ${run.run_attempt}` : nothing}
    </dd>`;
};

const npmFacts = (
  row: LedgerVersion,
  run: PublishRun | null,
): TemplateResult => {
  if (row.npm_integrity === null)
    return html`<dt id="npm">npm</dt>
      <dd>Not published</dd>`;

  return html`<dt id="npm">Published to npm</dt>
    <dd>${date(row.npm_published_at)}</dd>
    ${runFacts(run)}
    <dt id="integrity">Integrity</dt>
    <dd><code class="hash">${row.npm_integrity}</code></dd>
    ${
      row.npm_deprecated === null
        ? nothing
        : html`<dt id="deprecated">Deprecated</dt>
            <dd>${row.npm_deprecated}</dd>`
    }`;
};

/** The install line for a version npm has, pinned exactly; a deprecated version's warning is the fact above it. */
const installFacts = (row: LedgerVersion): TemplateResult | typeof nothing =>
  row.npm_integrity === null
    ? nothing
    : html`<dt id="install">Install</dt>
        <dd><code>npm install ${row.name}@${row.version}</code></dd>`;

/** The breaking-change marker of a version whose notes carry the heading, linking that heading. */
const breakingNotice = (
  note: ReleaseNote | undefined,
): TemplateResult | typeof nothing =>
  note?.breaking
    ? html`<p class="notice" role="note">
        <span class="tag breaking">Breaking</span> This version has
        <a href=${`#${note.breaking}`}>breaking changes</a>.
      </p>`
    : nothing;

const tagFacts = (row: LedgerVersion): TemplateResult => {
  const tag = tagOf(row);

  return row.git_sha === null
    ? html`<dt id="tag">Git tag</dt>
        <dd>None recorded</dd>`
    : html`<dt id="tag">Git tag</dt>
        <dd>
          <a href=${`${REPOSITORY}/tree/${encodeURIComponent(tag)}`}
            ><code>${tag}</code></a
          >
          at <code class="hash">${row.git_sha.slice(0, 12)}</code>
        </dd>`;
};

const diffFacts = (
  versions: readonly LedgerVersion[],
  row: LedgerVersion,
): TemplateResult | typeof nothing => {
  const source = diff(versions, row);
  const files = diff(versions, row, filesDiffPath);

  return html`${
    source
      ? html`<dt id="diff">Diff</dt>
          <dd>${source} on DiffsHub</dd>`
      : nothing
  }${
    files
      ? html`<dt id="files">Published files</dt>
          <dd>${files}</dd>`
      : nothing
  }`;
};

const PRERELEASE_NOTES = {
  canary: 'A canary build, published for testing ahead of a release.',
  prerelease: 'A prerelease, published ahead of a stable release.',
} as const;

/** The prerelease marker, and a note when a newer stable version exists. */
const versionNotices = (
  router: UIRouter,
  versions: readonly LedgerVersion[],
  row: LedgerVersion,
  latest: LedgerVersion | null,
): TemplateResult => {
  const kind = prereleaseKind(row.version);

  return html`${
    kind
      ? html`<p class="notice" role="note">
          <span class="tag">${kind}</span> ${PRERELEASE_NOTES[kind]}
        </p>`
      : nothing
  }${
    latest && isOlderThan(versions, row, latest)
      ? html`<p class="notice" role="note">
          A newer stable version exists.
          <a
            href=${router.stateService.href('releases.package.latest', {
              pkg: row.name,
            })}
            >See the latest, ${latest.version}</a
          >.
        </p>`
      : nothing
  }`;
};

/** Where a version's docs are: its major's line when one is published, else the package's current pages. */
function docsOf(
  name: PackageName,
  version: string,
): { page: string; reference: string | null } {
  const id = `${name}/v${major(version)}`;
  const line = SNAPSHOT_LINES.find((listed) => listed.id === id);
  const [page, reference] = line?.roots ?? [];

  return page && reference
    ? { page: page.slice(0, -1), reference }
    : { page: packagePagePath(name), reference: API_REFERENCES[name] };
}

/** The docs page and API reference for the version's major, for a package the catalog lists. */
const docsFacts = ({
  name,
  version,
}: LedgerVersion): TemplateResult | typeof nothing => {
  if (!isPackageName(name)) return nothing;

  const { page, reference } = docsOf(name, version);

  return html`<dt id="docs">Docs</dt>
    <dd>
      <a href=${page}>Package page</a>${
        reference === null
          ? nothing
          : html`, <a href=${reference}>API reference</a>`
      }
    </dd>`;
};

const versionLink = (
  router: UIRouter,
  { name: pkg, version }: LedgerVersion,
  rel: 'prev' | 'next',
): TemplateResult =>
  html`<a
    class=${rel}
    rel=${rel}
    href=${router.stateService.href(
      'releases.package.version',
      { pkg, version },
      { inherit: false },
    )}
    ><span class="pager-label">${rel === 'prev' ? 'Previous' : 'Next'}</span>
    ${version}</a
  >`;

/** The versions either side of this one, in the package page's order; an end of the list links nothing. */
const versionPager = (
  router: UIRouter,
  versions: readonly LedgerVersion[],
  row: LedgerVersion,
): TemplateResult | typeof nothing => {
  const { older, newer } = adjacentIn(versions, row);

  if (!older && !newer) return nothing;

  return html`<nav class="pager" aria-label="Previous and next versions">
    ${older ? versionLink(router, older, 'prev') : nothing}
    ${newer ? versionLink(router, newer, 'next') : nothing}
  </nav>`;
};

const ghFacts = (row: LedgerVersion, term: string): TemplateResult =>
  html`<dt>${term}</dt>
    <dd>
      ${githubRelease(row)}${
        row.gh_published_at === null
          ? nothing
          : html`, ${date(row.gh_published_at)}`
      }
    </dd>`;

/** `releases.package.version`: one version's notes when its changelog has a section, then its facts, linking out to its GitHub release and its diff. */
export const VersionView: RoutedLitTemplate<{
  release: LedgerVersion;
  versions: LedgerVersion[];
  latest: LedgerVersion | null;
  notes: ReleaseNotes;
  publishRun: PublishRun | null;
}> = ({
  router,
  resolves: { release: row, versions, latest, notes, publishRun },
}) => {
  const note = notes[row.version];

  return html`
    ${crumbs(router, [
      {
        label: row.name,
        href: router.stateService.href('releases.package', { pkg: row.name }),
      },
      { label: row.version },
    ])}
    <h1>${row.name}@${row.version}</h1>
    ${versionNotices(router, versions, row, latest)} ${breakingNotice(note)}
    ${
      note
        ? html`<h2 id="notes">Release notes</h2>
            ${notesBody(note)}
            <h2 id="details">Details</h2>`
        : nothing
    }
    <dl class="facts">
      <dt id="status">Status</dt>
      <dd>${row.status}</dd>
      ${npmFacts(row, publishRun)} ${installFacts(row)} ${tagFacts(row)}
      ${ghFacts(row, note ? 'GitHub release' : 'Release notes')}
      ${diffFacts(versions, row)} ${docsFacts(row)}
    </dl>
    ${versionPager(router, versions, row)}
  `;
};

/** `releases.package.compare`: the files two versions published to npm, diffed once on the server and rendered by `release-diff.ts`. */
/** The patch link without JavaScript; a binding can't sit inside raw-text <noscript>, so the layout is baked into the template. */
const noscriptDownload = staticHtml`<noscript
  ><p>
    The diff renders with JavaScript.
    <a href="${unsafeStatic(LAYOUT)}/patch" download>Download the patch</a>
    instead.
  </p></noscript
>`;

/** The versions a compare covers, newest first: every one after `from`, up to and including `to`. */
const rangeOf = (
  versions: readonly LedgerVersion[],
  { from, to }: PublishedPair,
): LedgerVersion[] => {
  const at = (row: LedgerVersion) =>
    versions.findIndex(({ version }) => version === row.version);

  return versions.slice(at(to), at(from));
};

/** The range's notes, folded unless a single version has any; a range where none has notes shows nothing. */
const rangeNotes = (
  router: UIRouter,
  versions: readonly LedgerVersion[],
  notes: ReleaseNotes,
  pair: PublishedPair,
): TemplateResult | typeof nothing => {
  const rows = rangeOf(versions, pair);
  const noted = rows.filter(({ version }) => notes[version]).length;

  return noted === 0
    ? nothing
    : html`<details
        class="range-notes"
        aria-labelledby="notes"
        ?open=${noted === 1}
      >
        <summary>
          <h2 id="notes">Release notes</h2>
          <span class="range-count">${plural(noted, 'version')}</span>
        </summary>
        ${entryList(router, versions, rows, notes)}
      </details>`;
};

export const CompareView: RoutedLitTemplate<{
  pair: PublishedPair;
  versions: LedgerVersion[];
  notes: ReleaseNotes;
}> = ({ router, resolves: { pair, versions, notes } }) => {
  const { name: pkg } = pair.to;
  const range = `${pair.from.version}...${pair.to.version}`;
  const source = diffUrl(pair.from, pair.to);

  return html`
    ${crumbs(router, [
      {
        label: pkg,
        href: router.stateService.href('releases.package', { pkg }),
      },
      { label: range },
    ])}
    <h1>${pkg} ${range}</h1>
    <p>
      The files npm published for each version, compared as
      <code
        >npm diff --diff=${pkg}@${pair.from.version}
        --diff=${pkg}@${pair.to.version}</code
      >
      prints
      them.${
        source
          ? html` The git source compare is
              <a href=${source}>on DiffsHub</a>.`
          : nothing
      }
    </p>
    ${rangeNotes(router, versions, notes, pair)}
    <section
      class="npm-diff"
      data-npm-diff
      data-package=${pkg}
      data-from=${pair.from.version}
      data-to=${pair.to.version}
      aria-label="Changed files"
    >
      <p class="diff-status" role="status">Loading the diff…</p>
      ${noscriptDownload}
      <fieldset class="diff-filter" hidden>
        <legend>Show</legend>
      </fieldset>
      <button type="button" class="diff-fold-all" hidden>
        Collapse all files
      </button>
      <p class="diff-note" role="status"></p>
      <div class="diff-layout">
        <nav class="diff-nav" aria-label="Files" hidden>
          <button
            type="button"
            class="diff-nav-toggle"
            aria-expanded="false"
            aria-controls="diff-tree"
          >
            Files
          </button>
          <div class="diff-tree" id="diff-tree"></div>
        </nav>
        <ol class="diff-files"></ol>
      </div>
    </section>
  `;
};

/** `notFound`: the mount's otherwise state, and any package or version the ledger lacks. */
export const NotFoundView: RoutedLitTemplate = () => html`
  <h1>Not found</h1>
  <p>
    No release lives at this address.
    <a href=${`${RELEASES_MOUNT}/`}>See every package</a>.
  </p>
`;

/** The page while the ledger cannot be read. */
export const unavailableView = (): TemplateResult => html`
  <h1>Releases are unavailable</h1>
  <p>
    The release ledger could not be read. Until it is back,
    <a href=${`${REPOSITORY}/releases`}>GitHub</a> lists the releases.
  </p>
`;

/** The routed root: one `<ui-router>` around one `<ui-view>`. */
export const rootView = (router: UIRouterLit): TemplateResult =>
  html`<ui-router .uiRouter=${router}>${uiView()}</ui-router>`;
