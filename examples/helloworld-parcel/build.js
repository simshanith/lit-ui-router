// Runs `parcel build` with `--base=` as its public URL, into a fresh dist/.
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';

const base =
  process.argv
    .slice(2)
    .find((arg) => arg.startsWith('--base='))
    ?.slice('--base='.length) ?? '/';

rmSync('dist', { recursive: true, force: true });

const { status } = spawnSync(
  'parcel',
  ['build', 'index.html', '--public-url', base],
  { stdio: 'inherit', shell: process.platform === 'win32' },
);

process.exitCode = status ?? 1;
