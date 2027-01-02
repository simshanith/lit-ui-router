import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, describe, it } from 'node:test';

const SCRIPT = join(import.meta.dirname, 'pullfrog-backoff.ts');

const dir = mkdtempSync(join(tmpdir(), 'pullfrog-backoff-'));

after(() => {
  rmSync(dir, { recursive: true });
});

/** A gh with one run refused two minutes ago; GH_BROKEN fails its annotations. */
const FAKE_GH = `#!/usr/bin/env node
const args = process.argv.slice(2).join(' ');
const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
const print = (value) => console.log(JSON.stringify(value));
const pageInfo = { hasNextPage: false };
if (args.includes('/rerun-failed-jobs')) console.error('RERAN');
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
