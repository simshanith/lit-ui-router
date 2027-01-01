// pnpm reports "Already up to date" when only an example's own manifest or lock
// moved, so setup's second step has to find the npm installs that fell behind.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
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

/** The task's exit status and the examples it asked `pnpm` to install. */
type TaskRun = { status: number | null; names: string[] };

describe('setup_examples', () => {
  let root: string;

  const write = (file: string, at: number): void => {
    const path = join(root, 'examples', file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, '{}');
    utimesSync(path, at, at);
  };

  /** Runs the task with a `pnpm` that records its arguments and exits with `pnpmStatus`. */
  const run = (pnpmStatus = 0): TaskRun => {
    const calls = join(root, 'calls');
    writeFileSync(
      join(root, 'bin/pnpm'),
      `#!/bin/sh\nprintf '%s\\n' "$@" > '${calls}'\nexit ${pnpmStatus}\n`,
      { mode: 0o755 },
    );

    const { status } = spawnSync(
      'sh',
      ['-c', 'PATH="$1:$PATH" exec "$2"', 'sh', join(root, 'bin'), TASK],
      { env: { ...process.env, MISE_CONFIG_ROOT: root } },
    );

    const args = existsSync(calls) ? readFileSync(calls, 'utf8') : '';

    const names = [...args.matchAll(/^npm:example:install:(.+)$/gmu)];

    return { status, names: names.map(([, name]) => name ?? '') };
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'setup-examples-'));
    mkdirSync(join(root, 'bin'));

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

  it('installs an example whose npm install is missing or was aborted', () => {
    rmSync(join(root, 'examples/one', STAMP));
    assert.deepEqual(run(), { status: 0, names: ['one'] });
  });

  it('fails with the install and retries it on the next run', () => {
    write('two/package.json', CHANGED_AT);
    assert.deepEqual(run(3), { status: 3, names: ['two'] });
    write('two/package.json', SOURCES_AT);
    assert.deepEqual(run(), { status: 0, names: ['two'] });
  });

  it('runs as part of a full setup', () => {
    const config = readFileSync(
      join(workspaceRoot, '.config/mise/config.toml'),
      'utf8',
    );

    const setup = /^\[tasks\.setup\]\n.*?^\[/msu.exec(config)?.[0];

    assert.match(setup ?? '', /\|\| mise run setup_examples'/u);
  });
});
