import { globSync } from 'node:fs';
import { join } from 'node:path';

import type { KnipConfiguration, WorkspaceProjectConfig } from 'knip';

import { workspaceRoot } from '@tools/bootstrap/root.ts';
import type { ExportsTarget, PackageManifest } from '@tools/bootstrap/types.ts';
import { isRootMember, loadWorkspace } from '@tools/pnpm/workspace.ts';

// oxc-emit compiles src/<stem>.ts to dist/<stem>.js, dist/<stem>.d.ts and,
// with --development, dist/development/<stem>.js.
const DIST_TARGET = /^\.\/dist\/(?:development\/)?/;

const EMITTED_EXTENSION = /(?:\.d)?\.(?:ts|js)$/;

/** An exports target that is a path, not conditions, a fallback list, or null. */
const isTargetPath = (target: ExportsTarget): target is string =>
  typeof target === 'string';

function targetPaths(target: ExportsTarget): string[] {
  if (isTargetPath(target)) return [target];

  if (target === null) return [];

  if (Array.isArray(target)) return target.flatMap(targetPaths);

  return Object.values(target).flatMap(targetPaths);
}

/**
 * The src/ files a manifest's dist/ exports compile from. knip maps dist/ back
 * to src/ only through a tsconfig `outDir`, and tsc emits nothing here.
 */
function distSourceEntries(manifest: PackageManifest): string[] {
  const entries = new Set<string>();
  const targets = targetPaths(manifest.exports ?? null);
  const assets = new Set(targets.filter((t) => !EMITTED_EXTENSION.test(t)));

  for (const target of targets) {
    // a wildcard passthrough names no file, as knip itself treats `./*`
    if (!DIST_TARGET.test(target) || target.includes('*')) continue;

    // a non-JS asset such as custom-elements.json compiles from no src/ file
    if (assets.has(target)) continue;

    // nor does the declaration a script writes beside one, such as tokens.css.d.ts
    if (assets.has(target.replace(/\.d\.ts$/, ''))) continue;

    const stem = target.replace(DIST_TARGET, '').replace(EMITTED_EXTENSION, '');
    entries.add(`src/${stem}.ts`);
  }

  return [...entries];
}

// Type tests: the umbrella tsconfig compiles them, and nothing imports them.
const TYPE_TESTS = '**/*.types.ts';

function typeTestEntries(dir: string): string[] {
  const found = globSync(TYPE_TESTS, {
    cwd: dir,
    exclude: ['**/node_modules/**'],
  });

  return found.length > 0 ? [TYPE_TESTS] : [];
}

const workspaces = {
  '.': {
    // knip's mise plugin only turns on for a root mise.toml, and members keep their own
    mise: { config: ['.config/mise/config.toml', '*/*/mise.toml'] },
    ignoreDependencies: [
      // run ad hoc at the repo root; cf sites declare their own
      'cf',
      // Workers Builds runs `npx wrangler` from the repo root (tools/workers-builds/cloudflare-deploy.ts)
      'wrangler',
      // run ad hoc at the repo root (apps/sample-app-lit-e2e/README.md)
      '@playwright/cli',
      // ad-hoc `pnpm lint:package-json --format tap` (docs/TURBO.md)
      'eslint-formatter-tap',
      // knip applies root ignores to every workspace
      // floor-guard and check:bundle find <dep>-floor aliases by name; tsconfig paths read them by node_modules path
      /-floor$/,
      // compat lanes swap in <dep>-<major> through vitest aliases, tsconfig paths or a resolve hook, which knip doesn't count
      /^(?:lit-2|effect-3|mobx-6|vite-7)$/,
    ],
  },
  examples: {
    entry: ['*.test-d.ts'],
    // the tutorials are standalone npm projects with their own manifests
    ignore: ['*/**'],
  },
  'apps/sample-app-lit-vanilla': { entry: ['src/**/*.test-d.ts'] },
  'apps/sample-app-lit-signals': { entry: ['src/**/*.test-d.ts'] },
  'apps/sample-app-lit-effect': { entry: ['src/**/*.test-d.ts'] },
  'apps/sample-app-lit-mobx': { entry: ['src/**/*.test-d.ts'] },
  // vite.config.ts and tsconfig.json alias @uirouter/core to it
  'apps/sample-app-lit-runtime': { entry: ['src/compat/*.ts'] },
  'apps/sample-app-lit-e2e': {
    // reached from root mise tasks
    entry: ['scripts/*.ts'],
  },
  'packages/lit-ui-router': {
    // read by `cem analyze`, which knip has no plugin for
    entry: ['custom-elements-manifest.config.js'],
    ignoreDependencies: [
      // exact-pin alias pnpm dedupes the wide range onto (#454)
      'oxc-project-runtime',
    ],
  },
  'packages/lit-ui-router-effect': { entry: ['test-d/*.test-d.ts'] },
  'packages/lit-ui-router-mobx': { entry: ['test-d/*.test-d.ts'] },
  'packages/lit-ui-router-signals': { entry: ['test-d/*.test-d.ts'] },
  'packages/lit-ui-router-ssr': {
    // vite builds the fixture app from these by path, in vite-build.spec.ts
    entry: [
      'src/specs/vite-build/main.ts',
      'src/specs/vite-build/prerender*.ts',
      // node children run these by path, in runs-without-core.spec.ts
      'src/specs/runs-without-core/block-core.ts',
      'src/specs/runs-without-core/render.ts',
    ],
  },
  'packages/ui-router-registry': {
    entry: ['src/specs/*.test-d.ts', 'test-d/**/*.test-d.ts'],
  },
  'packages/shared/router-events': { entry: ['src/specs/*.test-d.ts'] },
  'packages/ui-router-devtools': {
    // the vite plugin reads demo/index.html alone; inline.html loads this
    entry: ['demo/inline.ts'],
    // the inlined @repo/router-events/observable-router declarations import it
    ignoreDependencies: ['@repo/router-types'],
  },
  'packages/shared/transition-status': { entry: ['src/specs/*.test-d.ts'] },
  'packages/eslint-plugin-lit-ui-router': {
    // oxlint fixture inputs, never imported
    ignore: ['test/oxlint/**/*.js'],
  },
  'tools/bundle-probe': {
    // bundled by path in free-of.test.ts, never imported
    entry: ['fixtures/*.ts'],
  },
  'tools/doc-example-check': {
    // read by path in check.test.ts, never imported
    entry: ['fixtures/*.ts'],
  },
  'tools/dts-backtest': {
    entry: [
      'fixtures/*.{ts,tsx}',
      'declared-data/**/*.ts',
      'registered/*.ts',
      'registry-data/**/*.ts',
      'registry-emit/**/*.ts',
      'registry-loose/*.ts',
      'registry-transition/**/*.ts',
      'effect-emit/*.ts',
      'route-transition/*/*.ts',
      'registry-runtime/*.ts',
      'barrels/*.ts',
      'compat/*.ts',
      'runtime-root/*.ts',
      'coreless/**/*.ts',
      'runtimeless/**/*.ts',
      'routed/**/*.ts',
      'tag-map/**/*.ts',
      'emit/*.ts',
      'emit-text/*.ts',
      'node10/*.ts',
      'app-data/**/*.ts',
      'view/**/*.ts',
    ],
    // the TS version matrix is imported by computed specifier
    ignoreDependencies: ['typescript-5.0', 'typescript-6'],
  },
  'tools/lit-template-lint': {
    // checked by path in check.test.ts, never imported
    entry: ['src/fixtures/**/*.ts'],
  },
  'tools/pnpm': { entry: ['src/**/*.test-d.ts'] },
  'tools/release': {
    // handed to pnpm by path as PNPM_CONFIG_PNPMFILE, never imported
    entry: ['src/steps/*.pnpmfile.mjs'],
  },
  'tools/workers-builds': {
    // run by path from the member's mise.toml, which knip does not read
    entry: ['preview-deployment.ts'],
  },
  'www/lit-ui-router.dev': {
    // is-server.ts is the wrangler alias target for lit-html/is-server.js
    entry: [
      '.vitepress/vite.config.ts',
      'worker/is-server.ts',
      // The VitePress root docs-line.ts builds a package's line from
      'line/.vitepress/config.ts',
      'line/.vitepress/theme/index.ts',
    ],
    // copied out of node_modules/<name>/dist by path in the vite config
    ignoreDependencies: [
      'sample-app-lit-vanilla',
      'sample-app-lit-mobx',
      'sample-app-lit-effect',
      'sample-app-lit-signals',
      // VitePress loads icon collections by the prefix in a VPIcon name
      '@iconify-json/lucide',
    ],
  },
  // cf reads the config from its working directory
  'www/v1.versions.lit-ui-router.dev': {
    entry: ['wrangler.config.ts'],
  },
} satisfies Record<string, WorkspaceProjectConfig>;

export default async function config(): Promise<KnipConfiguration> {
  const { members } = await loadWorkspace(workspaceRoot);

  const merged = new Map<string, WorkspaceProjectConfig>(
    Object.entries(workspaces),
  );

  for (const member of members) {
    if (isRootMember(member) || !member.manifest) continue;

    const derived = [
      ...distSourceEntries(member.manifest),
      ...typeTestEntries(join(workspaceRoot, member.dir)),
    ];

    if (derived.length === 0) continue;

    const workspace = merged.get(member.dir) ?? {};

    merged.set(member.dir, {
      ...workspace,
      entry: [...derived, ...[workspace.entry ?? []].flat()],
    });
  }

  return {
    // The types the repo gates on. Unused exports, types and duplicates stay
    // off: the sample apps export every element twice by design, and the
    // export surface has not been reviewed against knip yet.
    include: [
      'files',
      'dependencies',
      'unlisted',
      'catalog',
      'catalogReferences',
    ],
    // an ignore that stops matching anything is a finding, not a comfort
    treatConfigHintsAsErrors: true,
    workspaces: Object.fromEntries(merged),
  };
}
