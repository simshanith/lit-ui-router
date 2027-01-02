import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, describe, it } from 'node:test';

import { MAX_IN_FLIGHT } from './backoff.ts';

const SCRIPT = join(import.meta.dirname, 'pullfrog-backoff.ts');

const dir = mkdtempSync(join(tmpdir(), 'pullfrog-backoff-'));

after(() => {
  rmSync(dir, { recursive: true });
});

/**
 * A gh with one run refused two minutes ago, or with GH_BUSY runs in flight and run 99
 * deferred, and with GH_FRESH run 98 failed just now without an annotation; GH_BROKEN
 * fails the annotations.
 */
const FAKE_GH = `#!/usr/bin/env node
const args = process.argv.slice(2).join(' ');
const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const print = (value) => console.log(JSON.stringify(value));
const pageInfo = { hasNextPage: false };
if (args.includes('/rerun-failed-jobs')) console.error('RERAN');
else if (process.env.GH_BUSY) {
  const busy = Array.from({ length: Number(process.env.GH_BUSY) }, (_, i) => i + 1);
  const run = (id, more) => print({ id, node_id: 'r' + id, display_title: 'Review #' + id, run_attempt: 1, status: 'in_progress', conclusion: null, created_at: ago(3), run_started_at: ago(3), updated_at: ago(2), ...more });
  const job = (name, conclusion) => ({ pageInfo, nodes: [{ id: name, name, conclusion, startedAt: ago(2), completedAt: conclusion && ago(1) }] });
  if (args.includes('/workflows/')) {
    for (const id of busy) run(id);
    run(99, { status: 'completed', conclusion: 'failure' });
    if (process.env.GH_FRESH) run(98, { status: 'completed', conclusion: 'failure' });
  } else if (args.includes('on WorkflowRun')) {
    for (const id of busy) print({ databaseId: id, checkSuite: { gate: job('backoff', 'SUCCESS'), agent: job('pullfrog', null) } });
    print({ databaseId: 99, checkSuite: { gate: job('backoff', 'FAILURE'), agent: job('pullfrog', 'SKIPPED') } });
    if (process.env.GH_FRESH) print({ databaseId: 98, checkSuite: { gate: job('backoff', 'SUCCESS'), agent: job('pullfrog', 'FAILURE') } });
  } else if (process.env.GH_FRESH) {
    for (const id of ['backoff', 'pullfrog'])
      print({ id, annotations: { pageInfo, nodes: [] } });
  } else print({ id: 'backoff', annotations: { pageInfo, nodes: [{ annotationLevel: 'FAILURE', message: 'Deferred: too many reviews' }] } });
}
else if (args.includes('/workflows/')) print({ id: 1, node_id: 'r', display_title: 'Review #1', run_attempt: 1, status: 'completed', conclusion: 'failure', created_at: ago(Number(process.env.GH_AGE ?? 2) + 1), run_started_at: ago(3), updated_at: ago(2) });
else if (args.includes('on WorkflowRun')) print({ databaseId: 1, checkSuite: { gate: { pageInfo, nodes: [] }, agent: { pageInfo, nodes: [{ id: 'j', name: 'pullfrog', conclusion: 'FAILURE', startedAt: ago(3), completedAt: ago(2) }] } } });
else if (args.includes('on CheckRun')) {
  if (process.env.GH_BROKEN) process.exit(1);
  print({ id: 'j', annotations: { pageInfo, nodes: [{ annotationLevel: 'FAILURE', message: 'action failed: FreeUsageLimitError' }] } });
}
`;

writeFileSync(join(dir, 'gh'), FAKE_GH, { mode: 0o755 });

const run = (command: string, env: NodeJS.ProcessEnv = {}) => {
  const output = join(dir, 'output');
  writeFileSync(output, '');

  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [SCRIPT, command],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        // eslint-disable-next-line turbo/no-undeclared-env-vars -- only puts the fake gh first
        PATH: `${dir}${delimiter}${process.env.PATH}`,
        GITHUB_ACTIONS: 'true',
        GITHUB_OUTPUT: output,
        GITHUB_RUN_ID: '1000',
        ...env,
      },
    },
  );

  return { status, log: stdout + stderr, output: readFileSync(output, 'utf8') };
};

describe('gate', () => {
  it('defers during a back-off: the output, the annotation and a red step', () => {
    const { status, log, output } = run('gate');

    assert.equal(status, 1);
    assert.equal(output, 'deferred=true\n');
    assert.match(log, /^::error::Deferred: /m);
  });

  it('defers at the cap, and not for its own run', () => {
    const busy = { GH_BUSY: String(MAX_IN_FLIGHT) };
    const { status, log, output } = run('gate', busy);

    assert.equal(status, 1);
    assert.equal(output, 'deferred=true\n');
    assert.match(log, /^::error::Deferred: too many reviews \(5 of 5 /m);

    assert.equal(run('gate', { ...busy, GITHUB_RUN_ID: '1' }).status, 0);
  });

  it('still holds the cap while a fresh failure has no annotation', () => {
    const fresh = { GH_BUSY: String(MAX_IN_FLIGHT), GH_FRESH: '1' };
    const { status, log, output } = run('gate', fresh);

    assert.equal(status, 1);
    assert.equal(output, 'deferred=true\n');
    assert.match(log, /^::warning::.*no error annotation yet/m);

    assert.equal(run('drain', fresh).status, 1);
  });

  it('lets the run through when it cannot read the annotations', () => {
    const { status, log, output } = run('gate', { GH_BROKEN: '1' });

    assert.equal(status, 0);
    assert.equal(output, '');
    assert.match(log, /^::warning::back-off check failed, running anyway/m);
  });
});

describe('drain', () => {
  it('waits during a back-off', () => {
    const { status, log } = run('drain');

    assert.equal(status, 0);
    assert.match(log, /Review #1: wait/);
    assert.doesNotMatch(log, /Rerunning/);
  });

  it('reruns a deferred run once there is room', () => {
    const full = run('drain', { GH_BUSY: String(MAX_IN_FLIGHT) });

    assert.match(full.log, /Review #99: full/);
    assert.doesNotMatch(full.log, /Rerunning/);

    const { log } = run('drain', { GH_BUSY: String(MAX_IN_FLIGHT - 1) });

    assert.match(log, /Rerunning 99/);
  });

  it('stops, rerunning nothing, when it cannot read the annotations', () => {
    const { status, log } = run('drain', { GH_BROKEN: '1' });

    assert.equal(status, 1);
    assert.match(log, /^::error::/m);
    assert.doesNotMatch(log, /Rerunning/);
  });

  it('names a run it has given up on', () => {
    const { log } = run('drain', { GH_AGE: String(31 * 60) });

    assert.match(log, /Review #1: given up \(age\); rerun it by hand/);
  });
});
