// Copies the installed @uirouter/core into dist/ and applies rollback.patch,
// so the patched copy installs beside stock core instead of replacing it.
import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// rollback.patch is written against this release; a bump must re-derive it.
const TARGET_VERSION = '6.1.2';

// lib-esm is ESM under this package's type: module; a copied package.json would join the repo's package.json globs.
const COPIED = ['lib-esm', 'LICENSE'];

const main = (): void => {
  const packageDir = join(dirname(fileURLToPath(import.meta.url)), '..');

  const manifestPath = createRequire(import.meta.url).resolve(
    '@uirouter/core/package.json',
  );

  // SAFETY: a published package.json always carries a string version.
  const { version } = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    version: string;
  };

  if (version !== TARGET_VERSION) {
    console.error(
      `uirouter-core-patched: installed @uirouter/core is ${version}; rollback.patch targets ${TARGET_VERSION}`,
    );
    process.exitCode = 1;

    return;
  }

  const sourceDir = dirname(manifestPath);
  const distDir = join(packageDir, 'dist');

  rmSync(distDir, { recursive: true, force: true });

  for (const entry of COPIED) {
    cpSync(join(sourceDir, entry), join(distDir, entry), { recursive: true });
  }

  // Outside a repository git apply is all-or-nothing; inside one it skips gitignored dist/ paths and exits 0.
  execFileSync(
    'git',
    ['apply', '--verbose', join(packageDir, 'rollback.patch')],
    {
      cwd: distDir,
      env: { ...process.env, GIT_CEILING_DIRECTORIES: packageDir },
      stdio: 'inherit',
    },
  );
};

if (import.meta.main) main();
