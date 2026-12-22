// The lane split. ESLint owns manifests (package.json via
// eslint-plugin-package-json and eslint-plugin-pnpm, pnpm-workspace.yaml via
// eslint-plugin-pnpm). oxlint (.oxlintrc.json) owns JS/TS, including the
// lit-ui-router rules and, extended from @tools/lint-elements, the
// eslint-plugin-lit / -wc / -lit-a11y rules, all run as jsPlugins.
//
// This file stays at the root because ESLint resolves the nearest
// eslint.config.* per file, and the tutorials under examples/ ride it
// deliberately. It composes; the pieces live in @tools/eslint.
import repoRules from '@tools/eslint/rules/index.ts';
import { defineConfig, globalIgnores } from 'eslint/config';
import oxlint from 'eslint-plugin-oxlint';
import packageJson from 'eslint-plugin-package-json';
import { configs as pnpmConfigs } from 'eslint-plugin-pnpm';

// Every non-root manifest carries this; a later block that sets
// no-restricted-syntax for the same file replaces it, so such blocks re-list it.
const crossPackageScripts = {
  selector:
    'JSONProperty[key.value="scripts"] > JSONObjectExpression > JSONProperty > JSONLiteral[value=/\\b(?:node|tsx) +\\.\\.\\u002F/]',
  message:
    'Cross-package execution: scripts must not run files outside their own package with node/tsx. Depend on the owning package (its bin, as a workspace dep) or delegate via `turbo run <task>` / `pnpm --filter <pkg> run <script>`.',
};

export default defineConfig(
  globalIgnores([
    // build outputs (every output lives under a dist/ dir): parallel tasks
    // rewrite these mid-lint, so the **/package.json glob must never traverse them
    '**/dist/**',
    'www/lit-ui-router.dev/reference/*/**',
    'tools/release/.cache/**',
    '**/coverage/**',
    '**/node_modules/**',
    '**/client_modules/**',
    '**/.vitepress/cache/**',
    '**/.claude/**',
    // this example ships its own eslint.config.js, which ESLint resolves ahead
    // of this one for every file beneath it — including package.json, which
    // would otherwise drop out of //#lint:package-json unannounced
    'examples/lint-eslint/**',
    // same shape: an npm-managed app with its own eslint.config.js, whose
    // parser is never installed by the workspace
    'www/atlas.lit-ui-router.dev/app/**',
  ]),
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  {
    extends: [packageJson.configs.recommended],
    files: ['**/package.json'],
    rules: {
      'package-json/require-description': [
        'error',
        {
          ignorePrivate: true,
        },
      ],
    },
  },
  pnpmConfigs.json,
  pnpmConfigs.yaml,
  {
    files: ['**/package.json'],
    rules: {
      'pnpm/json-enforce-catalog': [
        'error',
        {
          // every spec goes through a catalog, workspace deps included
          allowedProtocols: [],
          // report catalog-version conflicts instead of auto-creating a new catalog
          conflicts: 'error',
          fields: [
            'dependencies',
            'devDependencies',
            'peerDependencies',
            'optionalDependencies',
          ],
        },
      ],
      // autoInsert would fix a missing catalog entry by inventing ^0.0.0.
      'pnpm/json-valid-catalog': ['error', { autoInsert: false }],
    },
  },
  {
    // Root scripts must not execute another workspace package's files: the
    // owning package exposes a script and the root delegates (turbo run <task>
    // or pnpm --filter). scripts/** stays runnable — the root owns it.
    files: ['package.json'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'JSONProperty[key.value="scripts"] > JSONObjectExpression > JSONProperty > JSONLiteral[value=/\\b(?:node|tsx) +(?:\\.\\u002F)?(?:tools|packages|apps|www|examples)\\u002F/]',
          message:
            "Cross-package execution: root scripts must not run another package's files with node/tsx. Add a script to the owning package and delegate via `turbo run <task>` (cached) or `pnpm --filter <pkg> run <script>` (uncached).",
        },
      ],
    },
  },
  {
    // The same boundary for every other package: scripts must not reach into
    // a sibling (or the root) by relative parent path. Own files run
    // directly; another package's entry points come through a workspace
    // dep's bin or a turbo/pnpm delegation.
    files: ['**/package.json'],
    ignores: ['package.json'],
    rules: {
      'no-restricted-syntax': ['error', crossPackageScripts],
    },
  },
  {
    // published* catalogs feed only the shipped fields of published packages,
    // and those fields take nothing else; peerFloor* catalogs feed only
    // devDependencies. Also keeps workspace: and catalog:workspace out of
    // shipped fields, where pack substitution breaks published-manifest sorting.
    files: ['**/package.json'],
    // standalone npm projects with inline versions
    ignores: ['examples/*/package.json'],
    plugins: { repo: repoRules },
    rules: {
      'repo/catalog-fields': 'error',
    },
  },
  {
    // @tools/bootstrap is the one package a sibling may import by relative
    // path, because tooling that runs before `pnpm install` has no
    // node_modules to resolve a bare specifier against. That only holds while
    // the package needs nothing installed: no dependencies at all, and
    // devDependencies limited to the lint/typecheck/format toolchain that
    // never reaches its runtime. The .oxlintrc.json override on
    // tools/bootstrap/**/*.ts covers the other escape — a relative import out
    // of the package — and neither guard subsumes the other.
    files: ['tools/bootstrap/package.json'],
    rules: {
      'no-restricted-syntax': [
        'error',
        crossPackageScripts,
        {
          selector:
            'JSONProperty:matches([key.value="dependencies"], [key.value="peerDependencies"], [key.value="optionalDependencies"])',
          message:
            '@tools/bootstrap must resolve with no node_modules: it takes no dependencies of any kind. Put the helper that needs one in @tools/shared instead.',
        },
        {
          selector:
            'JSONProperty[key.value="devDependencies"] > JSONObjectExpression > JSONProperty:not([key.value="@types/node"]):not([key.value="oxfmt"]):not([key.value="oxlint"]):not([key.value="typescript"])',
          message:
            '@tools/bootstrap devDependencies are limited to @types/node, oxfmt, oxlint and typescript — anything else is a package that has to be installed before this one can be read.',
        },
      ],
    },
  },
  {
    // Workspace members advertising dist-resolved types must pass-split their
    // build: turbo typecheck/lint depend on ^build:types only, so a dist-typed
    // package without one leaves dependents typechecking against a missing dist.
    // Src-exported types and buildless manifests are exempt by condition.
    files: [
      'packages/*/package.json',
      'apps/*/package.json',
      'tools/*/package.json',
      'www/lit-ui-router.dev/package.json',
      'examples/package.json',
    ],
    plugins: { repo: repoRules },
    rules: {
      'repo/require-build-types': 'error',
    },
  },
  {
    // examples/* are standalone `npm ci` projects (StackBlitz): inline versions required.
    files: ['examples/*/package.json'],
    rules: {
      'pnpm/json-enforce-catalog': 'off',
    },
  },
  {
    files: ['pnpm-workspace.yaml'],
    rules: {
      // Per-adapter peer catalogs may coincide; name-only would flag the publishedPeer/typescript6-compat pins.
      'pnpm/yaml-no-duplicate-catalog-item': [
        'error',
        {
          checkDuplicates: 'exact-version',
          allow: [
            '@lit-labs/ssr',
            'lit-ui-router',
            'lit-ui-router-floor',
            'ui-router-server-floor',
          ],
        },
      ],
    },
  },
  // Keep last: disables any rules oxlint already enforces.
  oxlint.buildFromOxlintConfigFile('./.oxlintrc.json'),
);
