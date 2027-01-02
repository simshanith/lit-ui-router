import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { workspaceRoot } from '@tools/bootstrap/root.ts';
import type { Exec } from '@tools/shared/exec.ts';
import { parse } from 'yaml';

import { backoffAt, MAX_IN_FLIGHT, planDrain, roomAt } from './backoff.ts';
import {
  AGENT_JOB,
  ANNOTATION_GRACE_MS,
  ANNOTATIONS_QUERY,
  GATE_JOB,
  HIDDEN_JOB_GRACE_MS,
  JOBS_QUERY,
  nodesArgs,
  readRuns,
  rerunArgs,
  runListArgs,
  WORKFLOW,
} from './runs.ts';

const NOW = Date.parse('2026-12-20T05:05:00Z');

/** The error annotation of a run refused on 20 December. */
const REFUSED =
  'action failed: provider error: Free usage limit reached. Connect a provider or subscribe to OpenCode Go to keep going, or switch models. (429): {"type":"error","error":{"type":"FreeUsageLimitError","message":"Free usage limit reached."}}';

const DEFERRED = "Deferred: OpenCode's free model is refusing runs.";

/** One job of a run, with its error annotations when it failed. */
type FakeJob = {
  name: string;
  conclusion: string | null;
  errors?: readonly string[];
  /** Minutes after 05:00. */
  at?: number;
  /** GitHub lists a job it is still creating as null. */
  hidden?: boolean;
};

type FakeRun = {
  id: number;
  attempt?: number;
  status?: string;
  conclusion?: string | null;
  startedAt?: string;
  updatedAt?: string;
  jobs?: readonly FakeJob[];
};

const minute = (value: number): string => `2026-12-20T05:0${value}:00Z`;

const listing = (run: FakeRun): string =>
  JSON.stringify({
    id: run.id,
    node_id: `run-${run.id}`,
    display_title: `Review #${run.id}`,
    run_attempt: run.attempt ?? 1,
    status: run.status ?? 'completed',
    conclusion: run.conclusion === undefined ? 'failure' : run.conclusion,
    created_at: minute(0),
    run_started_at: run.startedAt ?? minute(0),
    updated_at: run.updatedAt ?? minute(2),
    // The API returns more than the schema reads
    head_branch: 'main',
  });

const jobsNode = (run: FakeRun): string => {
  const jobs = (run.jobs ?? []).map(
    ({ name, conclusion, at = 0, hidden = false }, index) => ({
      name,
      node: hidden
        ? null
        : {
            id: `job-${run.id}-${index}`,
            name,
            conclusion,
            startedAt: minute(at),
            completedAt: conclusion === null ? null : minute(at + 1),
          },
    }),
  );

  const named = (name: string) => ({
    pageInfo: { hasNextPage: false },
    nodes: jobs.filter((job) => job.name === name).map(({ node }) => node),
  });

  return JSON.stringify({
    databaseId: run.id,
    checkSuite: { agent: named(AGENT_JOB), gate: named(GATE_JOB) },
  });
};

const annotationsNode = (id: string, errors: readonly string[]): string =>
  JSON.stringify({
    id,
    annotations: {
      pageInfo: { hasNextPage: false },
      nodes: [
        { annotationLevel: 'WARNING', message: `noise ${REFUSED}` },
        ...errors.map((message) => ({ annotationLevel: 'FAILURE', message })),
      ],
    },
  });

/** A gh over `runs`; `broken` picks the query that fails, `calls` records the argv. */
const fakeGh = (runs: readonly FakeRun[], broken?: string) => {
  const calls: (readonly string[])[] = [];

  const answer = (args: readonly string[]): string => {
    if (!args.includes('graphql')) return runs.map(listing).join('\n');

    const ids = args.flatMap((arg) =>
      arg.startsWith('ids[]=') ? [arg.slice('ids[]='.length)] : [],
    );

    if (args.includes(`query=${JOBS_QUERY}`))
      return runs
        .flatMap((run) =>
          ids.includes(`run-${run.id}`) ? [jobsNode(run)] : [],
        )
        .join('\n');

    return ids
      .map((id) => {
        const [, run, job] = id.split('-').map(Number);
        const fake = runs.find((r) => r.id === run)?.jobs?.[job ?? 0];

        return annotationsNode(id, fake?.errors ?? []);
      })
      .join('\n');
  };

  const exec: Exec = (_command, args) => {
    calls.push(args);

    return broken !== undefined && args.includes(`query=${broken}`)
      ? Promise.reject(new Error('HTTP 403: rate limit'))
      : Promise.resolve({ stdout: answer(args), stderr: '' });
  };

  return { exec, calls };
};

const agentFailed = (error: string, at?: number): FakeJob => ({
  name: AGENT_JOB,
  conclusion: 'FAILURE',
  errors: [error],
  at,
});

const gateFailed = (error: string): FakeJob => ({
  name: GATE_JOB,
  conclusion: 'FAILURE',
  errors: [error],
});

const AGENT_SKIPPED: FakeJob = { name: AGENT_JOB, conclusion: 'SKIPPED' };

const outcomes = async (jobs: readonly FakeJob[]): Promise<string[]> => {
  const [run] = await readRuns(NOW, fakeGh([{ id: 1, jobs }]).exec);

  return (run?.attempts ?? []).map(({ outcome }) => outcome);
};

describe('argv', () => {
  it('lists the runs of the workflow since a time', () => {
    assert.deepEqual(runListArgs(Date.parse('2026-12-17T00:00:00Z')), [
      'api',
      '--paginate',
      'repos/{owner}/{repo}/actions/workflows/pullfrog.yml/runs?per_page=100&created=%3E%3D2026-12-17T00%3A00%3A00.000Z',
      '--jq',
      '.workflow_runs[] | tojson',
    ]);
  });

  it('queries nodes by id, and reruns failed jobs in one request', () => {
    assert.deepEqual(nodesArgs('q', ['a', 'b']), [
      'api',
      'graphql',
      '-f',
      'query=q',
      '-f',
      'ids[]=a',
      '-f',
      'ids[]=b',
      '--jq',
      '.data.nodes[] | tojson',
    ]);

    assert.deepEqual(rerunArgs(7), [
      'api',
      '--method',
      'POST',
      'repos/{owner}/{repo}/actions/runs/7/rerun-failed-jobs',
    ]);
  });
});

describe('an attempt', () => {
  it("is refused by the action's own error", async () => {
    assert.deepEqual(await outcomes([agentFailed(REFUSED)]), ['refused']);
  });

  it('is not refused by a timeout whose message or log quotes the refusal', async () => {
    const source = readFileSync(import.meta.filename, 'utf8');

    for (const error of [
      'action failed: timed out',
      `${source}\n##[error]action failed: timed out`,
      `quoting: ${REFUSED}`,
    ])
      assert.deepEqual(await outcomes([agentFailed(error)]), ['other']);
  });

  it('is deferred by the gate alone, and served when a broken gate let it through', async () => {
    assert.deepEqual(await outcomes([gateFailed(DEFERRED), AGENT_SKIPPED]), [
      'deferred',
    ]);

    const broken = gateFailed('Process completed with exit code 1.');

    assert.deepEqual(
      await outcomes([broken, { name: AGENT_JOB, conclusion: 'SUCCESS' }]),
      ['served'],
    );

    assert.deepEqual(await outcomes([broken, agentFailed(REFUSED)]), [
      'refused',
    ]);
  });

  it('keeps its outcome when a later one is running, in start order', async () => {
    assert.deepEqual(
      await outcomes([
        { name: AGENT_JOB, conclusion: null, at: 6 },
        agentFailed(REFUSED, 4),
        { name: AGENT_JOB, conclusion: 'SUCCESS', at: 2 },
      ]),
      ['served', 'refused'],
    );
  });
});

describe('readRuns', () => {
  it('reads one listing when every run was skipped, or served before the reset and the last hour', async () => {
    const { exec, calls } = fakeGh([
      { id: 1, conclusion: 'success', updatedAt: '2026-12-19T23:59:59Z' },
      { id: 2, conclusion: 'skipped' },
    ]);

    const runs = await readRuns(NOW, exec);

    assert.equal(calls.length, 1);
    assert.deepEqual(
      runs.map(({ attempts }) => attempts.map(({ outcome }) => outcome)),
      [['served'], []],
    );
  });

  it('starts a served attempt when its agent job started, not its run', async () => {
    const { exec, calls } = fakeGh([
      {
        id: 1,
        conclusion: 'success',
        jobs: [
          { name: GATE_JOB, conclusion: 'SUCCESS' },
          { name: AGENT_JOB, conclusion: 'SUCCESS', at: 1 },
        ],
      },
    ]);

    const [run] = await readRuns(NOW, exec);

    assert.equal(calls.length, 2);

    assert.deepEqual(run?.attempts, [
      {
        startedAt: Date.parse(minute(1)),
        endedAt: Date.parse(minute(2)),
        outcome: 'served',
      },
    ]);
  });

  it('reads 100 failed runs in three requests', async () => {
    const failed = Array.from({ length: 100 }, (_, id) => ({
      id,
      jobs: [agentFailed(REFUSED)],
    }));

    const { exec, calls } = fakeGh(failed);
    await readRuns(NOW, exec);

    assert.equal(calls.length, 3);
  });

  it('rejects when a query fails, so a refusal never goes missing', async () => {
    const runs = [
      { id: 1, jobs: [agentFailed(REFUSED)] },
      ...[2, 3, 4, 5].map((id) => ({
        id,
        jobs: [gateFailed(DEFERRED), AGENT_SKIPPED],
      })),
    ];

    const plan = planDrain(await readRuns(NOW, fakeGh(runs).exec), NOW);

    assert.equal(plan.backoff.kind, 'backoff');
    assert.deepEqual(plan.rerun, []);

    for (const broken of [JOBS_QUERY, ANNOTATIONS_QUERY])
      await assert.rejects(readRuns(NOW, fakeGh(runs, broken).exec), /403/);
  });

  it('rejects a partial answer', async () => {
    const answerWith =
      (line: string): Exec =>
      (_command, args) =>
        Promise.resolve({
          stdout: args.includes('graphql') ? line : listing({ id: 1 }),
          stderr: '',
        });

    for (const line of [
      '',
      'null',
      jobsNode({ id: 1 }).replace('false', 'true'),
    ])
      await assert.rejects(readRuns(NOW, answerWith(line)));
  });

  it('waits for the annotations of a job that just failed, then reads it as another failure', async () => {
    const unannotated = { name: AGENT_JOB, conclusion: 'FAILURE' };

    const { exec } = fakeGh([
      { id: 1, jobs: [agentFailed(REFUSED)] },
      { id: 2, jobs: [unannotated] },
    ]);

    const endedAt = Date.parse(minute(1));

    await assert.rejects(
      readRuns(endedAt + ANNOTATION_GRACE_MS - 1, exec),
      /job-2-0 has no error annotation yet/,
    );

    const now = endedAt + ANNOTATION_GRACE_MS;
    const plan = planDrain(await readRuns(now, exec), now);

    // The old silent failure hides neither the refusal nor the run waiting on it
    assert.equal(plan.backoff.kind, 'backoff');
    assert.deepEqual(
      plan.waiting.map(({ run, verdict }) => [run.id, verdict.kind]),
      [[1, 'wait']],
    );
  });

  it('counts a run served before midnight in the hour after it', async () => {
    const { exec } = fakeGh([
      {
        id: 1,
        conclusion: 'success',
        updatedAt: '2026-12-19T23:50:00Z',
        jobs: [{ name: AGENT_JOB, conclusion: 'SUCCESS' }],
      },
    ]);

    const [run] = await readRuns(Date.parse('2026-12-20T00:10:00Z'), exec);

    assert.equal(run?.agentStarts.length, 1);
  });

  it('holds a burst to the cap while a fresh refusal has no annotation yet', async () => {
    const now = Date.parse(minute(2));

    const burst = Array.from({ length: 12 }, (_, i) => ({
      id: 10 + i,
      status: 'in_progress',
      conclusion: null,
      startedAt: `2026-12-20T05:01:${String(i + 10)}Z`,
    }));

    const { exec } = fakeGh([
      { id: 1, jobs: [{ name: AGENT_JOB, conclusion: 'FAILURE' }] },
      ...burst,
    ]);

    const notes: string[] = [];

    const runs = await readRuns(now, exec, (message) => {
      notes.push(message);
    });

    assert.match(notes.join(), /job-1-0 has no error annotation yet/);

    assert.equal(
      burst.filter(({ id }) => roomAt(runs, now, id).free > 0).length,
      MAX_IN_FLIGHT,
    );

    await assert.rejects(readRuns(now, exec), /no error annotation yet/);
  });

  it('still counts a run with a job GitHub is creating, and stops a drain on it', async () => {
    const { exec } = fakeGh([
      {
        id: 1,
        status: 'in_progress',
        conclusion: null,
        jobs: [
          { name: GATE_JOB, conclusion: 'SUCCESS' },
          { name: AGENT_JOB, conclusion: null, hidden: true },
        ],
      },
    ]);

    const [run] = await readRuns(NOW, exec, () => {});

    assert.equal(run?.claim, 'admitted');
    await assert.rejects(readRuns(NOW, exec), /run 1 has a job GitHub/);
  });

  it('gives up on a job GitHub never shows once its run is over for a while', async () => {
    assert.equal(HIDDEN_JOB_GRACE_MS, 5 * 60_000);

    const { exec } = fakeGh([
      {
        id: 1,
        jobs: [
          { name: GATE_JOB, conclusion: 'SUCCESS' },
          { name: AGENT_JOB, conclusion: 'FAILURE', hidden: true },
        ],
      },
      { id: 2, jobs: [gateFailed(DEFERRED), AGENT_SKIPPED] },
    ]);

    const endedAt = Date.parse(minute(2));

    await assert.rejects(
      readRuns(endedAt + HIDDEN_JOB_GRACE_MS - 1, exec),
      /run 1 has a job GitHub/,
    );

    for (const age of [HIDDEN_JOB_GRACE_MS, 29 * 60 * 60_000]) {
      const now = endedAt + age;
      const plan = planDrain(await readRuns(now, exec), now);

      assert.deepEqual(
        plan.rerun.map(({ id }) => id),
        [2],
      );
    }
  });

  it('waits for a job GitHub is creating for as long as its run is in flight', async () => {
    const { exec } = fakeGh([
      {
        id: 1,
        status: 'in_progress',
        conclusion: null,
        jobs: [{ name: GATE_JOB, conclusion: null, hidden: true }],
      },
    ]);

    const now = Date.parse(minute(2)) + 2 * HIDDEN_JOB_GRACE_MS;

    await assert.rejects(readRuns(now, exec), /run 1 has a job GitHub/);
  });

  it('reruns a deferred run whose gate job GitHub never shows', async () => {
    const now = Date.parse(minute(2)) + HIDDEN_JOB_GRACE_MS;
    const hiddenGate = { ...gateFailed(DEFERRED), hidden: true };

    const queued = async (jobs: readonly FakeJob[]): Promise<number> => {
      const runs = await readRuns(now, fakeGh([{ id: 1, jobs }]).exec);

      assert.equal(backoffAt(runs, now).kind, 'clear');

      return planDrain(runs, now).rerun.length;
    };

    assert.equal(await queued([hiddenGate, AGENT_SKIPPED]), 1);

    // An agent job that ran last, or is hidden too, may have failed for any reason
    const ran = {
      name: AGENT_JOB,
      conclusion: 'FAILURE',
      errors: ['x'],
      at: 1,
    };

    const hiddenAgent = { ...ran, hidden: true };

    assert.equal(await queued([hiddenGate, AGENT_SKIPPED, ran]), 0);
    assert.equal(await queued([hiddenGate, hiddenAgent]), 0);
    assert.equal(await queued([hiddenGate, AGENT_SKIPPED, hiddenAgent]), 0);
  });

  it('lets a run with a job GitHub never shows neither start nor clear a back-off', async () => {
    const now = Date.parse(minute(2)) + HIDDEN_JOB_GRACE_MS;
    const refused = { id: 1, jobs: [agentFailed(REFUSED)] };

    for (const conclusion of ['failure', 'success', 'cancelled']) {
      const hidden = {
        id: 2,
        conclusion,
        jobs: [
          { name: GATE_JOB, conclusion: 'SUCCESS' },
          { name: AGENT_JOB, conclusion: 'SUCCESS', at: 1, hidden: true },
        ],
      };

      const alone = await readRuns(now, fakeGh([hidden]).exec);

      assert.deepEqual(alone[0]?.attempts, []);
      assert.equal(backoffAt(alone, now).kind, 'clear');
      assert.deepEqual(planDrain(alone, now).waiting, []);

      const both = await readRuns(now, fakeGh([refused, hidden]).exec);

      assert.equal(backoffAt(both, now).kind, 'backoff');
    }
  });

  it("asks for its own jobs by name, past other workflows' check runs", () => {
    for (const name of [AGENT_JOB, GATE_JOB])
      assert.ok(JOBS_QUERY.includes(`checkType: ALL, checkName: "${name}"`));
  });
});

describe('the claim of a run in flight', () => {
  const claim = async (
    jobs: readonly FakeJob[],
    overrides: Partial<FakeRun> = {},
  ): Promise<string | undefined> => {
    const inFlight = { status: 'in_progress', conclusion: null };

    const [run] = await readRuns(
      NOW,
      fakeGh([{ id: 1, ...inFlight, jobs, ...overrides }]).exec,
    );

    return run?.claim;
  };

  const passed: FakeJob = { name: GATE_JOB, conclusion: 'SUCCESS' };

  it('is undecided until the gate has answered', async () => {
    assert.equal(await claim([]), 'undecided');

    assert.equal(
      await claim([{ name: GATE_JOB, conclusion: null }]),
      'undecided',
    );
  });

  it('is admitted from the gate to the end of the agent job, by a broken gate too', async () => {
    const broken = gateFailed('Process completed with exit code 1.');
    const running = { name: AGENT_JOB, conclusion: null, at: 1 };
    const ended = { name: AGENT_JOB, conclusion: 'SUCCESS', at: 1 };

    assert.equal(await claim([passed]), 'admitted');
    assert.equal(await claim([broken]), 'admitted');
    assert.equal(await claim([passed, running]), 'admitted');
    assert.equal(await claim([passed, ended]), 'none');
  });

  it('is none for a deferred, skipped or finished run', async () => {
    assert.equal(await claim([gateFailed(DEFERRED)]), 'none');
    assert.equal(await claim([gateFailed(DEFERRED), AGENT_SKIPPED]), 'none');
    assert.equal(
      await claim([{ name: GATE_JOB, conclusion: 'SKIPPED' }]),
      'none',
    );

    assert.equal(
      await claim([passed], { status: 'completed', conclusion: 'failure' }),
      'none',
    );
  });

  it('goes by the latest attempt: through the gate again after a deferral, past it after a refusal', async () => {
    const rerun = { attempt: 2, startedAt: minute(5) };

    assert.equal(
      await claim([gateFailed(DEFERRED), AGENT_SKIPPED], rerun),
      'undecided',
    );

    assert.equal(
      await claim([passed, agentFailed(REFUSED, 1)], rerun),
      'admitted',
    );
  });
});

describe('a deferral', () => {
  it('starts no agent job, and its rerun starts one', async () => {
    const jobs = [gateFailed(DEFERRED), AGENT_SKIPPED];
    const [deferred] = await readRuns(NOW, fakeGh([{ id: 1, jobs }]).exec);

    assert.deepEqual(deferred?.agentStarts, []);

    const [served] = await readRuns(
      NOW,
      fakeGh([
        {
          id: 1,
          attempt: 2,
          conclusion: 'success',
          jobs: [...jobs, { name: AGENT_JOB, conclusion: 'SUCCESS', at: 3 }],
        },
      ]).exec,
    );

    assert.deepEqual(served?.agentStarts, [Date.parse(minute(3))]);
  });

  it('is read before its annotation shows, so a burst does not open the gate', async () => {
    const unannotated = { name: GATE_JOB, conclusion: 'FAILURE' };

    const [run] = await readRuns(
      Date.parse(minute(1)),
      fakeGh([{ id: 1, jobs: [unannotated, AGENT_SKIPPED] }]).exec,
    );

    assert.equal(run?.attempts.at(-1)?.outcome, 'deferred');
  });
});

describe('pullfrog.yml', () => {
  type Workflow = {
    jobs: Record<
      string,
      {
        name?: string;
        needs?: string;
        if?: string;
        outputs?: Record<string, string>;
        steps?: readonly { uses?: string; env?: Record<string, string> }[];
      }
    >;
  };

  // SAFETY: a tracked workflow actionlint checks; a missing job fails the asserts below
  const { jobs } = parse(
    readFileSync(join(workspaceRoot, '.github/workflows', WORKFLOW), 'utf8'),
  ) as Workflow;

  it('reports the jobs under the names an attempt is read by', () => {
    for (const job of [AGENT_JOB, GATE_JOB]) {
      assert.ok(job in jobs);
      // An unnamed job reports under its id
      assert.equal(jobs[job]?.name, undefined);
    }
  });

  it('runs the CLI release the pinned action ships', () => {
    const agent = jobs[AGENT_JOB]?.steps?.find(({ uses }) =>
      uses?.startsWith('pullfrog/pullfrog@'),
    );

    assert.equal(agent?.env?.PULLFROG_EXACT_VERSION, '1');
  });

  it('holds the agent back only for a deferral, a skip or a cancelled run', () => {
    assert.equal(
      jobs[GATE_JOB]?.outputs?.deferred,
      '${{ steps.gate.outputs.deferred }}',
    );

    assert.equal(jobs[AGENT_JOB]?.needs, GATE_JOB);

    assert.equal(
      jobs[AGENT_JOB]?.if,
      "!cancelled() && needs.backoff.result != 'skipped' && needs.backoff.outputs.deferred != 'true'",
    );
  });
});
