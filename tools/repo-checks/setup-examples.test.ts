// pnpm reports "Already up to date" when only an example's own manifest or lock
// moved, so setup's second step has to find the npm installs that fell behind.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

import { workspaceRoot } from '@tools/bootstrap/root.ts';

const TASK = join(workspaceRoot, '.config/mise/tasks/setup_examples');

const STAMP = 'node_modules/.package-lock.json';

const SOURCES_AT = 1000;

const INSTALLED_AT = 2000;

const CHANGED_AT = 3000;

// Stands in for concurrently: runs each install command, and fails if any does.
const PNPM = `#!/bin/sh
status=0
for arg in "$@"; do
  case "$arg" in "npm run "*) sh -c "$arg" || status=1 ;; esac
done
exit $status
`;

// Records the example and stamps it like npm, which fails a `prepare` only afterwards.
const NPM = `#!/bin/sh
example="\${2#example:install:}"
echo "$example" >> "$CALLS"
mkdir -p "$example/node_modules"
touch "$example/node_modules/.package-lock.json"
[ "$example" != "$FAILING" ]
`;

/** The task's exit status and the examples it installed. */
type TaskRun = { status: number | null; names: string[] };

describe('setup_examples', () => {
  let root: string;

  const write = (file: string, at: number): void => {
    const path = join(root, 'examples', file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, '{}');
    utimesSync(path, at, at);
  };

  /** Runs the task against the stand-ins; the `failing` example's install fails. */
  const run = (failing = ''): TaskRun => {
    const calls = join(root, 'calls');
    writeFileSync(calls, '');

    const { status } = spawnSync(
      'sh',
      ['-c', 'PATH="$1:$PATH" exec "$2"', 'sh', join(root, 'bin'), TASK],
      {
        env: {
          ...process.env,
          MISE_CONFIG_ROOT: root,
          CALLS: calls,
          FAILING: failing,
        },
      },
    );

    const names = readFileSync(calls, 'utf8').split('\n').filter(Boolean);

    return { status, names };
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'setup-examples-'));
    mkdirSync(join(root, 'bin'));
    writeFileSync(join(root, 'bin/pnpm'), PNPM, { mode: 0o755 });
    writeFileSync(join(root, 'bin/npm'), NPM, { mode: 0o755 });

    for (const example of ['one', 'two']) {
      write(`${example}/package.json`, SOURCES_AT);
      write(`${example}/package-lock.json`, SOURCES_AT);
      write(`${example}/${STAMP}`, INSTALLED_AT);
    }
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it('installs nothing when every example is current', () => {
    assert.deepEqual(run(), { status: 0, names: [] });
  });

  for (const source of ['package.json', 'package-lock.json']) {
    it(`installs only the example whose ${source} changed`, () => {
      write(`two/${source}`, CHANGED_AT);
      assert.deepEqual(run(), { status: 0, names: ['two'] });
    });
  }

  // macOS's bash 3.2 compares whole seconds, so a tie can hide a later change.
  for (const source of ['package.json', 'package-lock.json']) {
    it(`installs an example whose ${source} is as old as its stamp, once`, () => {
      write(`two/${source}`, INSTALLED_AT);
      assert.deepEqual(run(), { status: 0, names: ['two'] });
      assert.deepEqual(run(), { status: 0, names: [] });
    });
  }

  it('installs nothing when the stamp is one second newer', () => {
    write('two/package.json', INSTALLED_AT - 1);
    write('two/package-lock.json', INSTALLED_AT - 1);
    assert.deepEqual(run(), { status: 0, names: [] });
  });

  it('installs an example whose npm install is missing', () => {
    rmSync(join(root, 'examples/one', STAMP));
    assert.deepEqual(run(), { status: 0, names: ['one'] });
  });

  it('fails with an install and retries only that example on the next run', () => {
    write('one/package.json', CHANGED_AT);
    write('two/package.json', CHANGED_AT);
    assert.deepEqual(run('two'), { status: 1, names: ['one', 'two'] });
    assert.deepEqual(run(), { status: 0, names: ['two'] });
  });

  it('runs as part of a full setup', () => {
    const config = readFileSync(
      join(workspaceRoot, '.config/mise/config.toml'),
      'utf8',
    );

    const setup = /^\[tasks\.setup\]\n.*?^\[/msu.exec(config)?.[0];

    // The whole line, so a disabled or reworded guard fails too.
    assert.ok(
      setup
        ?.split('\n')
        .includes(
          `  '[ -n "\${usage_release:-}\${usage_filter:-}" ] || mise run setup_examples',`,
        ),
      'setup.run lacks the setup_examples step',
    );
  });
});
