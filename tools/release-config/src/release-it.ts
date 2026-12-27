import {
  skipUnconsumedCatalogCommit,
  WORKSPACE_FILE,
} from './catalog-commits.ts';
import { finalizeContext, footerPartial } from './notes.ts';

// The one release-it config for every publishable package. Each package keeps a
// .release-it.js that imports and re-exports it so release-it's cwd-based config
// lookup (and `pnpm exec release-it` run inside a package) still resolves; knip
// skips a bare `export { default } from` config, so the import is load-bearing.
//
// Code, not JSON, because conventional-changelog-writer 9 takes template
// partials as functions rather than handlebars strings.
//
// Everything defaults to false: the workflows turn individual steps on via CLI
// flags, which is what keeps the pipeline's argv in @tools/release the single
// place a release behaviour changes.
export default {
  git: {
    commit: false,
    tag: false,
    tagName: '${npm.name}@${version}',
    push: false,
    requireUpstream: false,
  },
  github: {
    release: false,
    releaseName: 'Release ${npm.name}@${version}',
    autoGenerate: false,
  },
  npm: {
    publish: false,
  },
  plugins: {
    '@release-it/conventional-changelog': {
      preset: {
        name: 'conventionalcommits',
        // Explicit types, not the preset defaults: a package-scoped range of
        // only hidden types lists no commits. `refactor` is listed because a
        // package's whole release can be one — #530 added exported API under
        // that type. `docs` is listed for the same reason: it edits shipped
        // .d.ts comments, so a patch range can be nothing but docs commits (#834).
        types: [
          { type: 'feat', section: 'Features' },
          { type: 'fix', section: 'Bug Fixes' },
          { type: 'refactor', section: 'Code Refactoring' },
          { type: 'perf', section: 'Performance Improvements' },
          { type: 'revert', section: 'Reverts' },
          { type: 'build', section: 'Build System' },
          { type: 'docs', section: 'Documentation' },
        ],
        // Only `#<digits>` is an issue; `#dev-gate` and `package.json#imports` are not.
        issuePrefixes: [/#(?=\d+(?![\w-]))/],
        // `@name` is a JSDoc tag, npm scope or decorator, not a user; notes.ts renders it as code.
        formatUserUrl: () => '',
      },
      // Relative to cwd, so each package's notes stay scoped to its own dir,
      // plus the workspace file whose catalogs feed its packed manifest. The
      // package's CHANGELOG.md is release text, never a change to the package.
      gitRawCommitsOpts: {
        path: ['.', ':(exclude)CHANGELOG.md', `:(top)${WORKSPACE_FILE}`],
        // The generator's own format plus a blank line after `%B`: the parser swallows the line after a breaking note's footer, which would be `-hash-`.
        format: '%B%n%n-hash-%n%H%n-gitTags-%n%d%n-committerDate-%n%ci',
      },
      ignoreRecommendedBump: true,
      writerOpts: {
        // release-it already names the GitHub release, so the preset's
        // `## <version> (<date>)` line would only duplicate it.
        headerPartial: () => '',
        // Workspace-file-only commits count only when they change a consumed entry.
        skip: skipUnconsumedCatalogCommit,
        // notes.ts pairs reverts itself; the built-in filter drops both silently.
        ignoreReverted: false,
        finalizeContext,
        footerPartial,
      },
    },
  },
};
