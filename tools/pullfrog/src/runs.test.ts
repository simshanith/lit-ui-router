import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { workspaceRoot } from '@tools/bootstrap/root.ts';
import type { Exec } from '@tools/shared/exec.ts';
import { parse } from 'yaml';

import {
  AGENT_JOB,
  AGENT_STEP,
  failedLogArgs,
  GATE_JOB,
  GATE_STEP,
  isRefusalLog,
  jobListArgs,
  readRuns,
  rerunArgs,
  runListArgs,
  WORKFLOW,
} from './runs.ts';

const NOW = Date.parse('2026-12-20T06:00:00Z');

/** The error line of a run refused on 20 December, as `gh run view --log-failed` prints it. */
const REFUSED_LOG =
  'pullfrog\tUNKNOWN STEP\t2026-12-20T22:16:28.5579093Z ##[error]action failed: provider error: Free usage limit reached. Connect a provider or subscribe to OpenCode Go to keep going, or switch models. (429): {"type":"error","error":{"type":"FreeUsageLimitError","message":"Free usage limit reached."}}\n';

/** The listing fields a test varies. */
type ListedFields = {
  run_attempt?: number;
  status?: string;
  conclusion?: string | null;
  created_at?: string;
  updated_at?: string;
};

/** One line of the run listing. */
const listedRun = (id: number, overrides: ListedFields = {}): string =>
  JSON.stringify({
    id,
    display_title: `Review #${id}`,
    run_attempt: 1,
    status: 'completed',
    conclusion: 'failure',
    created_at: '2026-12-20T05:00:00Z',
    run_started_at: '2026-12-20T05:00:00Z',
    updated_at: '2026-12-20T05:02:00Z',
    // The API returns more than the schema reads
    head_branch: 'main',
    ...overrides,
  });

/** One line of a run's job listing: a first attempt that failed at `step`. */
const failedJob = (name: string, step: string): string =>
  JSON.stringify({
    name,
    run_attempt: 1,
    conclusion: 'failure',
    started_at: '2026-12-20T05:00:10Z',
    completed_at: '2026-12-20T05:01:50Z',
    steps: [
      { name: 'Checkout code', conclusion: 'success' },
      { name: step, conclusion: 'failure' },
    ],
  });

const RUNNING_JOB = JSON.stringify({
  name: AGENT_JOB,
  run_attempt: 2,
  conclusion: null,
  started_at: '2026-12-20T05:10:10Z',
  completed_at: null,
  steps: [{ name: AGENT_STEP, conclusion: null }],
});

/** A gh that answers by argv; an argv it doesn't know rejects. */
const fakeGh = (answers: ReadonlyMap<string, string>) => {
  const calls: string[] = [];

  const exec: Exec = (_command, args) => {
    const key = args.join(' ');
    calls.push(key);
    const stdout = answers.get(key);

    if (stdout === undefined) return Promise.reject(new Error(`no ${key}`));

    return Promise.resolve({ stdout, stderr: '' });
  };

  return { exec, calls };
};

const LIST = runListArgs(Date.parse('2026-12-17T00:00:00Z')).join(' ');

const jobs = (id: number): string => jobListArgs(id).join(' ');

const log = (id: number, attempt = 1): string =>
  failedLogArgs(id, attempt).join(' ');

describe('argv', () => {
  it('lists the runs of the workflow since a time, every attempt of a run, and a log', () => {
    assert.equal(
      LIST,
      'api --paginate repos/{owner}/{repo}/actions/workflows/pullfrog.yml/runs?per_page=100&created=%3E%3D2026-12-17T00%3A00%3A00.000Z --jq .workflow_runs[] | tojson',
    );

    assert.equal(
      jobs(7),
      'api --paginate repos/{owner}/{repo}/actions/runs/7/jobs?filter=all&per_page=100 --jq .jobs[] | tojson',
    );

    assert.equal(log(7, 2), 'run view 7 --attempt 2 --log-failed');
    assert.deepEqual(rerunArgs(7), ['run', 'rerun', '7', '--failed']);
  });
});

describe('isRefusalLog', () => {
  it("matches the action's error line", () => {
    assert.equal(isRefusalLog(`setup\n${REFUSED_LOG}cleanup`), true);
  });

  it('ignores the name in agent output and in another failure', () => {
    assert.equal(
      isRefusalLog(
        '+ if (log.includes("FreeUsageLimitError"))\n##[error]action failed: timed out\n',
      ),
      false,
    );
  });
});

describe('readRuns', () => {
  it('reads one listing when every run was served', async () => {
    const { exec, calls } = fakeGh(
      new Map([[LIST, listedRun(1, { conclusion: 'success' })]]),
    );

    const [run] = await readRuns(NOW, exec);

    assert.deepEqual(calls, [LIST]);
    assert.equal(run?.attempts[0]?.outcome, 'served');
    assert.equal(run?.attempts[0]?.endedAt, Date.parse('2026-12-20T05:02:00Z'));
  });

  it('tells refused, deferred and other failures apart', async () => {
    const { exec, calls } = fakeGh(
      new Map([
        [LIST, [4, 3, 2, 1].map((id) => listedRun(id)).join('\n')],
        [jobs(1), failedJob(AGENT_JOB, AGENT_STEP)],
        [log(1), REFUSED_LOG],
        [jobs(2), failedJob(GATE_JOB, GATE_STEP)],
        [jobs(3), failedJob(AGENT_JOB, AGENT_STEP)],
        [log(3), '##[error]action failed: timed out'],
        [jobs(4), failedJob(GATE_JOB, 'Install dependencies')],
      ]),
    );

    const runs = await readRuns(NOW, exec);

    assert.deepEqual(
      runs.map((run) => [run.id, run.attempts.map((a) => a.outcome)]),
      [
        [1, ['refused']],
        [2, ['deferred']],
        [3, ['other']],
        [4, []],
      ],
    );

    assert.equal(calls.includes(log(2)), false);
  });

  it('reads the earlier attempts of a run in flight', async () => {
    const { exec } = fakeGh(
      new Map([
        [
          LIST,
          listedRun(1, {
            status: 'in_progress',
            conclusion: null,
            run_attempt: 2,
          }),
        ],
        [jobs(1), `${failedJob(AGENT_JOB, AGENT_STEP)}\n${RUNNING_JOB}`],
        [log(1), REFUSED_LOG],
      ]),
    );

    const [run] = await readRuns(NOW, exec);

    assert.equal(run?.inFlight, true);
    assert.deepEqual(
      run?.attempts.map((a) => [a.number, a.outcome]),
      [[1, 'refused']],
    );
  });

  it('skips runs too old to rerun or to count, and survives an unreadable log', async () => {
    const old = {
      created_at: '2026-12-18T05:00:00Z',
      updated_at: '2026-12-18T05:02:00Z',
    };

    const { exec, calls } = fakeGh(
      new Map([
        [LIST, `${listedRun(1, old)}\n${listedRun(2)}`],
        [jobs(2), failedJob(AGENT_JOB, AGENT_STEP)],
      ]),
    );

    const runs = await readRuns(NOW, exec);

    assert.deepEqual(
      runs.map((run) => [run.id, run.attempts[0]?.outcome]),
      [[2, 'other']],
    );

    assert.equal(calls.includes(jobs(1)), false);
  });

  it('rejects an API shape it does not know', async () => {
    const { exec } = fakeGh(new Map([[LIST, '{"id":1}']]));

    await assert.rejects(readRuns(NOW, exec));
  });
});

describe('the workflows', () => {
  type Workflow = {
    name: string;
    jobs: Record<string, { name?: string; steps: { name?: string }[] }>;
  };

  // SAFETY: a tracked workflow actionlint checks; a missing job or step fails the asserts below
  const load = (file: string): Workflow =>
    parse(
      readFileSync(join(workspaceRoot, '.github/workflows', file), 'utf8'),
    ) as Workflow;

  it('name the jobs and steps an attempt is read by', () => {
    const { jobs: declared } = load(WORKFLOW);

    for (const [job, step] of [
      [AGENT_JOB, AGENT_STEP],
      [GATE_JOB, GATE_STEP],
    ] as const) {
      // An unnamed job reports under its id
      assert.equal(declared[job]?.name, undefined);
      assert.ok(declared[job]?.steps.some(({ name }) => name === step));
    }
  });
});
