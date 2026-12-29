#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  globSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { cp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, relative } from 'node:path';

import { workspaceRoot } from '@tools/bootstrap/root.ts';

import { REDIRECTS } from '../catalog/redirects.ts';
import { redirectLines } from '../.vitepress/redirects.ts';
import {
  bakeCanonicals,
  bakedFile,
  finishSnapshot,
  snapshotDigest,
  snapshotPages,
  snapshotRoot,
  snapshotTag,
  writeSnapshotRules,
} from '../.vitepress/snapshot.ts';
import { BUNDLED_MANIFEST, type DocsVersion } from '../.vitepress/versions.ts';
import { SNAPSHOT_LINES } from '../worker/snapshot.ts';
import { bakeLine, buildLineAt } from './docs-line.ts';

// Builds a frozen docs snapshot: the whole site at a release tag, under its version's base, into
// www/<id>.versions.lit-ui-router.dev/dist/, which docs-snapshot-publish.ts uploads to the bucket.
// Usage: docs-snapshot.ts [version-id | <package>/v<N>] [--bake-only], default v1. A package's line
// is its page and reference alone, built by docs-line.ts. --bake-only skips the tag build
// and redoes the last step on the snapshot already there: its canonical links, _redirects and
// _headers. That step reads this checkout's built site, so build it first.

const SITE = 'www/lit-ui-router.dev';

const PACKAGE = join(import.meta.dirname, '..');

/** The version mechanism the tag predates, carried into its checkout so the snapshot renders the banner and the menu. */
export const VERSION_FILES = [
  '.vitepress/versions.ts',
  '.vitepress/version-menu.ts',
  '.vitepress/lines.ts',
  '.vitepress/theme/use-versions.ts',
  '.vitepress/theme/components/VersionBanner.vue',
  '.vitepress/theme/components/VersionMenu.vue',
  'public/versions.json',
] as const;

/** Text edits that register the copied components and the nav plugin, each of which must match once. */
export const VERSION_EDITS: readonly (readonly [
  file: string,
  from: string,
  to: string,
])[] = [
  [
    '.vitepress/theme/index.ts',
    "import ReleaseDiffPicker from './components/ReleaseDiffPicker.vue';\n",
    "import ReleaseDiffPicker from './components/ReleaseDiffPicker.vue';\nimport VersionBanner from './components/VersionBanner.vue';\nimport VersionMenu from './components/VersionMenu.vue';\nimport { VERSION_MENU } from '../version-menu.ts';\n",
  ],
  [
    '.vitepress/theme/index.ts',
    "      'not-found':",
    "      'layout-top': () => h(VersionBanner),\n      'not-found':",
  ],
  [
    '.vitepress/theme/index.ts',
    "    app.component('ReleaseDiffPicker', ReleaseDiffPicker);\n",
    "    app.component('ReleaseDiffPicker', ReleaseDiffPicker);\n    app.component(VERSION_MENU, VersionMenu);\n",
  ],
  [
    '.vitepress/config.ts',
    "    configFile: './.vitepress/vite.config.ts',\n",
    "    configFile: './.vitepress/vite.config.ts',\n    plugins: [versionMenuPlugin(NAV, process.env)],\n",
  ],
  [
    '.vitepress/config.ts',
    "import { analyticsHead } from './analytics.ts';\n",
    "import { analyticsHead } from './analytics.ts';\nimport { versionMenuPlugin } from './version-menu.ts';\n",
  ],
];

const run = (cwd: string, command: string, args: readonly string[]): void => {
  console.log(`$ ${command} ${args.join(' ')}`);
  execFileSync(command, args, { cwd, stdio: 'inherit' });
};

/** The main build's index guard as tags before config.ts's base check carry it; it fails any build under a version's base. */
const INDEX_GUARD =
  '      ...(await indexProblems(BUNDLED_MANIFEST, outDir)),\n';

/** Drops the index guard from the tag's config, where the tag has it. */
export function dropIndexGuard(site: string): void {
  const path = join(site, '.vitepress/config.ts');

  writeFileSync(path, readFileSync(path, 'utf8').replace(INDEX_GUARD, ''));
}

/** Packages whose page and API reference come from another tag than the version's: those that tag documents at an API the version's line doesn't take. */
interface PackageSource {
  version: string;
  tag: string;
  packages: readonly string[];
}

export const PACKAGE_SOURCES: readonly PackageSource[] = [
  {
    version: 'v1',
    // The last release tag with ui-router-mobx 0.3, the range lit-ui-router-mobx 1.x peers on; the adapter's reference documents the store it re-exports.
    tag: 'ui-router-navigation-location-plugin@1.3.0',
    packages: ['ui-router-mobx', 'lit-ui-router-mobx'],
  },
];

/** Copies the version mechanism into the tag's site and registers it, unless the tag already has it. */
function overlayVersions(site: string): void {
  const theme = join(site, '.vitepress/theme/index.ts');

  if (readFileSync(theme, 'utf8').includes('VersionBanner')) return;

  for (const file of VERSION_FILES)
    copyFileSync(join(PACKAGE, file), join(site, file));

  for (const [file, from, to] of VERSION_EDITS) {
    const path = join(site, file);
    const text = readFileSync(path, 'utf8');

    if (text.split(from).length !== 2)
      throw new Error(`${file}: expected one ${JSON.stringify(from)}`);
    writeFileSync(path, text.replace(from, to));
  }
}

/** The sample apps' bundles the site copies into assets/; the snapshot links the main site's apps instead. */
const sampleAppAssets = (site: string): string[] =>
  globSync('node_modules/sample-app-lit-*/dist/**/assets/*', { cwd: site }).map(
    (file) => basename(file),
  );

/** Runs `use` on a throwaway worktree of the tag, set up, and removes it after. */
async function withCheckout(
  tag: string,
  use: (checkout: string) => Promise<void>,
): Promise<void> {
  const checkout = mkdtempSync(join(tmpdir(), 'docs-snapshot-'));

  // Outside the try: a failed add registers no worktree for the cleanup to remove.
  run(workspaceRoot, 'git', [
    'worktree',
    'add',
    '--detach',
    checkout,
    `${tag}^{commit}`,
  ]);

  try {
    run(checkout, 'mise', ['trust', '--quiet']);
    run(checkout, 'mise', ['install']);
    run(checkout, 'mise', ['run', 'setup']);
    await use(checkout);
  } finally {
    run(workspaceRoot, 'git', ['worktree', 'remove', '--force', checkout]);
  }
}

/** Replaces the packages' pages and generated API references in `site` with those in `source`. */
export async function overlayPackages(
  site: string,
  source: string,
  packages: readonly string[],
): Promise<void> {
  for (const name of packages) {
    const page = join('packages', `${name}.md`);
    const reference = join('reference', name);

    copyFileSync(join(source, page), join(site, page));
    // Emptied first, so a symbol only the version's tag has leaves no page behind.
    await rm(join(site, reference), { recursive: true });
    await cp(join(source, reference), join(site, reference), {
      recursive: true,
    });
  }
}

/** Generates the packages' API references at the tag and overlays them, with their pages, on `site`. */
const overlayFromTag = (
  site: string,
  { tag, packages }: PackageSource,
): Promise<void> =>
  withCheckout(tag, async (checkout) => {
    run(checkout, 'mise', [
      'exec',
      '--',
      'turbo',
      'run',
      'docs:api',
      ...packages.map((name) => `--filter=${name}`),
    ]);
    await overlayPackages(site, join(checkout, SITE), packages);
  });

/** Builds the tag's site under the version's base into `target`, finished but without canonical links. */
const buildAtTag = (
  { id, path, label }: DocsVersion,
  tag: string,
  target: string,
): Promise<void> =>
  withCheckout(tag, async (checkout) => {
    const out = join(checkout, 'snapshot-out');
    const site = join(checkout, SITE);

    overlayVersions(site);
    // The site's dependencies and generated pages; the base-path build below reruns only VitePress.
    run(checkout, 'mise', [
      'exec',
      '--',
      'turbo',
      'run',
      'build',
      '--filter=@www/lit-ui-router.dev',
    ]);

    // After that build, which would regenerate the references and needs the guard's cache key.
    for (const source of PACKAGE_SOURCES)
      if (source.version === id) await overlayFromTag(site, source);

    dropIndexGuard(site);
    run(site, 'mise', [
      'exec',
      '--',
      // Tags before versionMenuPlugin have the menu in the nav only with the switch on.
      'env',
      'WWW_VERSION_MENU=1',
      'pnpm',
      'exec',
      'vitepress',
      'build',
      '.',
      '--base',
      path,
      '--outDir',
      out,
    ]);
    await finishSnapshot(out, path, label, sampleAppAssets(site));

    if (!(await snapshotPages(out)).includes('index.html'))
      throw new Error(`${out}: no index.html`);

    await rm(target, { recursive: true, force: true });
    await mkdir(join(target, '..'), { recursive: true });
    await cp(out, target, { recursive: true });
  });

const main = async (): Promise<void> => {
  const args = process.argv.slice(2);
  const bakeOnly = args.includes('--bake-only');
  const id = args.find((arg) => !arg.startsWith('--')) ?? 'v1';
  const line = SNAPSHOT_LINES.find((candidate) => candidate.id === id);
  const tag = snapshotTag(id);

  if (!tag || !line) {
    console.error(
      `docs-snapshot.ts: no versions.json entry with a tag for ${id}`,
    );
    process.exitCode = 2;

    return;
  }

  const mainBuild = join(PACKAGE, 'dist');

  if (!existsSync(join(mainBuild, 'index.html'))) {
    console.error(
      `docs-snapshot.ts: ${relative(workspaceRoot, mainBuild)} holds no build to resolve canonical links against: run turbo run build --filter=@www/lit-ui-router.dev`,
    );
    process.exitCode = 2;

    return;
  }

  const root = join(workspaceRoot, snapshotRoot(id));
  const version = BUNDLED_MANIFEST.others.find((other) => other.id === id);
  const target = version ? join(root, id) : root;

  if (!bakeOnly)
    await (version
      ? buildAtTag(version, tag, target)
      : withCheckout(tag, (checkout) =>
          buildLineAt(checkout, line, tag, target),
        ));

  if (!existsSync(join(root, version ? `${id}/index.html` : bakedFile(line)))) {
    console.error(
      `docs-snapshot.ts: ${relative(workspaceRoot, target)} holds no snapshot to bake: run without --bake-only`,
    );
    process.exitCode = 2;

    return;
  }

  if (version) {
    await bakeCanonicals(target, mainBuild, redirectLines(REDIRECTS));
    await writeSnapshotRules(
      root,
      version.path,
      readFileSync(join(PACKAGE, 'public', '_headers'), 'utf8'),
    );
  } else await bakeLine(root, mainBuild);

  const pages = await snapshotPages(target);
  const { files, bytes } = snapshotDigest(root);

  console.log(
    `${relative(workspaceRoot, root)}: ${tag}, ${pages.length} pages, ${files} files, ${(bytes / 1e6).toFixed(1)} MB`,
  );
};

if (import.meta.main) await main();
