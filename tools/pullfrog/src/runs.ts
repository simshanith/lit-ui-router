// Reads recent Pullfrog runs through gh, as argv arrays tests assert through an
// injectable Exec, and says how each attempt ended.

import { messageOf } from '@tools/shared/errors.ts';
import { defaultCapture, type Exec } from '@tools/shared/exec.ts';
import { logWarning } from '@tools/shared/gha.ts';
import * as v from 'valibot';

import {
  lastReset,
  LOOKBACK_MS,
  MAX_ATTEMPTS,
  QUEUE_MS,
  type Attempt,
  type Outcome,
  type PullfrogRun,
} from './backoff.ts';

export const WORKFLOW = 'pullfrog.yml';

/** The job and step that call the model. */
export const AGENT_JOB = 'pullfrog';

export const AGENT_STEP = 'Run agent';

/** The job and step that defer a run; only this step failing means deferred. */
export const GATE_JOB = 'backoff';

export const GATE_STEP = 'Check the back-off';

const TimeSchema = v.pipe(
  v.string(),
  v.isoTimestamp(),
  v.transform((time) => Date.parse(time)),
);

const RunSchema = v.object({
  id: v.number(),
  display_title: v.string(),
  run_attempt: v.number(),
  status: v.string(),
  conclusion: v.nullable(v.string()),
  created_at: TimeSchema,
  run_started_at: TimeSchema,
  updated_at: TimeSchema,
});

const StepSchema = v.object({
  name: v.string(),
  conclusion: v.nullable(v.string()),
});

const JobSchema = v.object({
  name: v.string(),
  run_attempt: v.number(),
  conclusion: v.nullable(v.string()),
  started_at: v.nullable(TimeSchema),
  completed_at: v.nullable(TimeSchema),
  steps: v.array(StepSchema),
});

/** Runs read at once; each costs one listing and a log per failed attempt. */
const READ_CONCURRENCY = 8;

type ListedRun = v.InferOutput<typeof RunSchema>;

type Job = v.InferOutput<typeof JobSchema>;

/** `gh api` argv printing one JSON object per line, across every page. */
const listArgs = (path: string, list: string): string[] => [
  'api',
  '--paginate',
  `repos/{owner}/{repo}/actions/${path}`,
  '--jq',
  `.${list}[] | tojson`,
];

export const runListArgs = (since: number): string[] => {
  const created = encodeURIComponent(`>=${new Date(since).toISOString()}`);

  return listArgs(
    `workflows/${WORKFLOW}/runs?per_page=100&created=${created}`,
    'workflow_runs',
  );
};

/** Every attempt's jobs in one listing. */
export const jobListArgs = (runId: number): string[] =>
  listArgs(`runs/${runId}/jobs?filter=all&per_page=100`, 'jobs');

export const failedLogArgs = (runId: number, attempt: number): string[] => [
  'run',
  'view',
  String(runId),
  '--attempt',
  String(attempt),
  '--log-failed',
];

export const rerunArgs = (runId: number): string[] => [
  'run',
  'rerun',
  String(runId),
  '--failed',
];

/**
 * Whether a failed attempt's log shows the refusal. Only the action's own error
 * line counts: the agent may print the error's name while reviewing this code.
 */
export const isRefusalLog = (log: string): boolean =>
  /##\[error\]action failed: .*FreeUsageLimitError/.test(log);

const parseLines = <const TSchema extends v.GenericSchema>(
  schema: TSchema,
  stdout: string,
): v.InferOutput<TSchema>[] =>
  stdout
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => v.parse(schema, JSON.parse(line)));

const failedAt = (job: Job, name: string, step: string): boolean =>
  job.name === name &&
  job.conclusion === 'failure' &&
  job.steps.some((s) => s.name === step && s.conclusion === 'failure');

/** An unreadable log says nothing about the limit; it must not stop the other runs. */
async function agentOutcome(
  runId: number,
  attempt: number,
  exec: Exec,
): Promise<Outcome> {
  try {
    const { stdout } = await exec('gh', failedLogArgs(runId, attempt));

    return isRefusalLog(stdout) ? 'refused' : 'other';
  } catch (error: unknown) {
    logWarning(
      `could not read the log of run ${runId} attempt ${attempt}: ${messageOf(error)}`,
    );

    return 'other';
  }
}

async function readAttempt(
  runId: number,
  job: Job,
  exec: Exec,
): Promise<Attempt[]> {
  const { run_attempt: number, started_at, completed_at } = job;

  if (started_at === null || completed_at === null) return [];

  const times = { number, startedAt: started_at, endedAt: completed_at };

  if (failedAt(job, GATE_JOB, GATE_STEP))
    return [{ ...times, outcome: 'deferred' }];

  if (failedAt(job, AGENT_JOB, AGENT_STEP))
    return [{ ...times, outcome: await agentOutcome(runId, number, exec) }];

  return [];
}

async function readAttempts(runId: number, exec: Exec): Promise<Attempt[]> {
  const { stdout } = await exec('gh', jobListArgs(runId));
  const attempts: Attempt[] = [];

  for (const job of parseLines(JobSchema, stdout))
    attempts.push(...(await readAttempt(runId, job, exec)));

  return attempts;
}

const isServed = (run: ListedRun): boolean => run.conclusion === 'success';

async function readRun(run: ListedRun, exec: Exec): Promise<PullfrogRun> {
  const attempts: Attempt[] = isServed(run)
    ? [
        {
          number: run.run_attempt,
          startedAt: run.run_started_at,
          endedAt: run.updated_at,
          outcome: 'served',
        },
      ]
    : await readAttempts(run.id, exec);

  return {
    id: run.id,
    title: run.display_title,
    createdAt: run.created_at,
    attempt: run.run_attempt,
    inFlight: run.status !== 'completed',
    attempts,
  };
}

/** Whether a run that wasn't served can still matter: to the back-off, or as a waiting run. */
const isRelevant = (run: ListedRun, clearedAt: number, now: number): boolean =>
  run.status !== 'completed' ||
  run.updated_at >= clearedAt ||
  (run.conclusion === 'failure' &&
    run.run_attempt < MAX_ATTEMPTS &&
    now - run.created_at <= QUEUE_MS);

/**
 * The recent runs, oldest first. Jobs and logs are read only for the runs that
 * can matter, so a day without a refusal costs one request.
 */
export async function readRuns(
  now: number,
  exec: Exec = defaultCapture,
): Promise<PullfrogRun[]> {
  const { stdout } = await exec('gh', runListArgs(now - LOOKBACK_MS));

  const listed = parseLines(RunSchema, stdout).toSorted((a, b) => a.id - b.id);

  const clearedAt = Math.max(
    lastReset(now),
    ...listed.filter(isServed).map((run) => run.updated_at),
  );

  const relevant = listed.filter(
    (run) => isServed(run) || isRelevant(run, clearedAt, now),
  );

  const runs: PullfrogRun[] = [];

  for (let i = 0; i < relevant.length; i += READ_CONCURRENCY) {
    const batch = relevant.slice(i, i + READ_CONCURRENCY);
    runs.push(...(await Promise.all(batch.map((run) => readRun(run, exec)))));
  }

  return runs;
}

export async function rerun(
  runId: number,
  exec: Exec = defaultCapture,
): Promise<void> {
  await exec('gh', rerunArgs(runId));
}
