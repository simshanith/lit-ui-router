// Reads recent Pullfrog runs through gh, as argv arrays tests assert through an
// injectable Exec, and says how each attempt ended. One listing and two GraphQL
// queries cover up to 100 runs. Anything unreadable throws: a refusal that went
// missing would read as a clear back-off. The gate alone carries on past a job GitHub
// can't show yet, so the cap still holds.

import { defaultCapture, type Exec } from '@tools/shared/exec.ts';
import * as v from 'valibot';

import {
  LOOKBACK_MS,
  servedCountsSince,
  type Attempt,
  type Outcome,
  type PullfrogRun,
} from './backoff.ts';

export const WORKFLOW = 'pullfrog.yml';

/** The job that calls the model. */
export const AGENT_JOB = 'pullfrog';

/** The job that defers a run. */
export const GATE_JOB = 'backoff';

/** How the gate's own error annotation starts, which tells a deferral from a broken gate. */
export const DEFERRED_PREFIX = 'Deferred: ';

/**
 * The Pullfrog action's own error annotation for a refusal. Anchored: the error's
 * name may also turn up in what the agent reads and prints.
 */
const REFUSED = /^action failed: .*FreeUsageLimitError/s;

/**
 * How long a failed job without annotations counts as unreadable. After that it has
 * none to show: a step can fail without one, and must not stop the drains for days.
 */
export const ANNOTATION_GRACE_MS = 5 * 60_000;

/**
 * How long after its run ended a job GitHub lists as null counts as unreadable. After
 * that it is left out: one stuck null must not stop the drains for the whole lookback.
 */
export const HIDDEN_JOB_GRACE_MS = 5 * 60_000;

/** The most ids GraphQL's `nodes` takes. */
const BATCH = 100;

const TimeSchema = v.pipe(
  v.string(),
  v.isoTimestamp(),
  v.transform((time) => Date.parse(time)),
);

const RunSchema = v.object({
  id: v.number(),
  node_id: v.string(),
  display_title: v.string(),
  run_attempt: v.number(),
  status: v.string(),
  conclusion: v.nullable(v.string()),
  created_at: TimeSchema,
  run_started_at: TimeSchema,
  updated_at: TimeSchema,
});

const JobSchema = v.object({
  id: v.string(),
  name: v.string(),
  conclusion: v.nullable(v.string()),
  startedAt: v.nullable(TimeSchema),
  completedAt: v.nullable(TimeSchema),
});

/** A whole connection: a second page would hide a job or an annotation, so it is an error. */
const wholeList = <const TSchema extends v.GenericSchema>(item: TSchema) =>
  v.object({
    pageInfo: v.object({ hasNextPage: v.literal(false) }),
    nodes: v.array(item),
  });

const JobsSchema = v.object({
  databaseId: v.number(),
  checkSuite: v.object({
    // GitHub lists a job it is still creating as null
    agent: wholeList(v.nullable(JobSchema)),
    gate: wholeList(v.nullable(JobSchema)),
  }),
});

const AnnotationsSchema = v.object({
  id: v.string(),
  annotations: wholeList(
    v.object({
      annotationLevel: v.nullable(v.string()),
      message: v.string(),
    }),
  ),
});

type ListedRun = v.InferOutput<typeof RunSchema>;

type Job = v.InferOutput<typeof JobSchema>;

/** `gh api` argv printing one JSON run per line, across every page. */
export const runListArgs = (since: number): string[] => {
  const created = encodeURIComponent(`>=${new Date(since).toISOString()}`);

  return [
    'api',
    '--paginate',
    `repos/{owner}/{repo}/actions/workflows/${WORKFLOW}/runs?per_page=100&created=${created}`,
    '--jq',
    '.workflow_runs[] | tojson',
  ];
};

/**
 * The two jobs of every attempt; a job is a check run in its workflow run's check
 * suite. By name, because other workflows' check runs on the same commit join that suite.
 */
export const JOBS_QUERY = `query($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on WorkflowRun {
      databaseId
      checkSuite {
        agent: checkRuns(first: 100, filterBy: { checkType: ALL, checkName: "${AGENT_JOB}" }) { ...jobs }
        gate: checkRuns(first: 100, filterBy: { checkType: ALL, checkName: "${GATE_JOB}" }) { ...jobs }
      }
    }
  }
}
fragment jobs on CheckRunConnection {
  pageInfo { hasNextPage }
  nodes { id name conclusion startedAt completedAt }
}`;

export const ANNOTATIONS_QUERY = `query($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on CheckRun {
      id
      annotations(first: 100) {
        pageInfo { hasNextPage }
        nodes { annotationLevel message }
      }
    }
  }
}`;

export const nodesArgs = (query: string, ids: readonly string[]): string[] => [
  'api',
  'graphql',
  '-f',
  `query=${query}`,
  ...ids.flatMap((id) => ['-f', `ids[]=${id}`]),
  '--jq',
  '.data.nodes[] | tojson',
];

/** The endpoint behind `gh run rerun --failed`, in one request instead of several. */
export const rerunArgs = (runId: number): string[] => [
  'api',
  '--method',
  'POST',
  `repos/{owner}/{repo}/actions/runs/${runId}/rerun-failed-jobs`,
];

const parseLines = <const TSchema extends v.GenericSchema>(
  schema: TSchema,
  stdout: string,
): v.InferOutput<TSchema>[] =>
  stdout
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => v.parse(schema, JSON.parse(line)));

async function readNodes<const TSchema extends v.GenericSchema>(
  query: string,
  ids: readonly string[],
  schema: TSchema,
  exec: Exec,
): Promise<v.InferOutput<TSchema>[]> {
  const nodes: v.InferOutput<TSchema>[] = [];

  for (let i = 0; i < ids.length; i += BATCH) {
    const batch = ids.slice(i, i + BATCH);
    const { stdout } = await exec('gh', nodesArgs(query, batch));
    nodes.push(...parseLines(schema, stdout));
  }

  if (nodes.length !== ids.length)
    throw new Error(
      `asked GitHub for ${ids.length} nodes, got ${nodes.length}`,
    );

  return nodes;
}

/** Told of each job GitHub can't show in full yet; what it hides may be a refusal. */
export type OnUnready = (message: string) => void;

const refuseUnready: OnUnready = (message) => {
  throw new Error(message);
};

/** Whether an agent job failed just now and shows no annotation yet. */
const isUnannotated = (
  job: Job,
  errors: readonly string[] | undefined,
  now: number,
): boolean =>
  job.name === AGENT_JOB &&
  errors?.length === 0 &&
  job.completedAt !== null &&
  now - job.completedAt < ANNOTATION_GRACE_MS;

/** Whether a job GitHub lists as null may still turn up. */
const mayStillShow = (run: ListedRun, now: number): boolean =>
  run.status !== 'completed' || now - run.updated_at < HIDDEN_JOB_GRACE_MS;

/** What a finished job says about the limit; `undefined` when it says nothing and its run went on. */
const outcomeOf = (
  job: Job,
  errors: readonly string[],
): Outcome | undefined => {
  if (job.name === GATE_JOB) {
    if (job.conclusion === 'CANCELLED') return 'other';

    if (job.conclusion !== 'FAILURE') return undefined;

    // No annotation yet reads as a deferral: a broken gate's run goes on to an agent job
    return errors.length === 0 ||
      errors.some((message) => message.startsWith(DEFERRED_PREFIX))
      ? 'deferred'
      : undefined;
  }

  if (job.name !== AGENT_JOB || job.conclusion === 'SKIPPED') return undefined;

  if (job.conclusion === 'SUCCESS') return 'served';

  return errors.some((message) => REFUSED.test(message)) ? 'refused' : 'other';
};

const readAttempt = (
  job: Job,
  errors: ReadonlyMap<string, readonly string[]>,
): Attempt[] => {
  const { startedAt, completedAt } = job;

  if (startedAt === null || completedAt === null) return [];

  const outcome = outcomeOf(job, errors.get(job.id) ?? []);

  return outcome === undefined
    ? []
    : [{ startedAt, endedAt: completedAt, outcome }];
};

/** The run's agent jobs that ran or are running, without the skipped ones of deferred attempts. */
const agentJobs = (jobs: readonly Job[]): Job[] =>
  jobs.filter(
    ({ name, conclusion }) => name === AGENT_JOB && conclusion !== 'SKIPPED',
  );

const stateOf = (run: ListedRun): PullfrogRun['state'] => {
  if (run.status !== 'completed') return 'in-flight';

  return run.conclusion === 'failure' ? 'failed' : 'done';
};

/** By start; a job without one is the newest. */
const byStart = (a: Job, b: Job): number =>
  (a.startedAt ?? Infinity) - (b.startedAt ?? Infinity);

/** The latest attempt's claim on the model. A rerun keeps the gate job of an attempt that passed it. */
const claimOf = (
  run: ListedRun,
  jobs: readonly Job[],
  errors: ReadonlyMap<string, readonly string[]>,
): PullfrogRun['claim'] => {
  if (run.status === 'completed') return 'none';

  const isCurrent = ({ startedAt }: Job): boolean =>
    startedAt === null || startedAt >= run.run_started_at;

  const agents = agentJobs(jobs).filter(isCurrent);

  if (agents.length > 0)
    return agents.some(({ conclusion }) => conclusion === null)
      ? 'admitted'
      : 'none';

  const gate = jobs
    .filter(({ name }) => name === GATE_JOB)
    .toSorted(byStart)
    .at(-1);

  if (gate?.conclusion == null) return 'undecided';

  // The run is a skipped one, or is being cancelled
  if (gate.conclusion === 'SKIPPED' || gate.conclusion === 'CANCELLED')
    return 'none';

  if (outcomeOf(gate, errors.get(gate.id) ?? []) !== 'deferred')
    return 'admitted';

  // The rerun of a deferred run goes through the gate again
  return isCurrent(gate) ? 'none' : 'undecided';
};

/**
 * The deferral behind a gate job GitHub lists as null: pullfrog.yml skips the agent job
 * of a failed run only then. A hidden agent job could have failed for any reason.
 */
const hiddenDeferral = (
  run: ListedRun,
  { agent, gate }: v.InferOutput<typeof JobsSchema>['checkSuite'],
): Attempt[] => {
  if (stateOf(run) !== 'failed' || !gate.nodes.includes(null)) return [];

  const agents = agent.nodes.filter((job) => job !== null);

  if (agents.length < agent.nodes.length) return [];

  const latest = agents.toSorted(byStart).at(-1);

  return latest?.conclusion === 'SKIPPED'
    ? [
        {
          startedAt: run.run_started_at,
          endedAt: run.updated_at,
          outcome: 'deferred',
        },
      ]
    : [];
};

/** What a run's jobs say about it. */
type RunJobs = Pick<PullfrogRun, 'attempts' | 'agentStarts' | 'claim'>;

/** What the jobs of every attempt say about each run, by run id. */
async function readJobs(
  runs: readonly ListedRun[],
  now: number,
  exec: Exec,
  onUnready: OnUnready,
): Promise<Map<number, RunJobs>> {
  const nodes = await readNodes(
    JOBS_QUERY,
    runs.map((run) => run.node_id),
    JobsSchema,
    exec,
  );

  const listed = new Map(runs.map((run) => [run.id, run]));

  const jobsByRun = nodes.map(({ databaseId, checkSuite }) => {
    const all = [...checkSuite.agent.nodes, ...checkSuite.gate.nodes];
    const jobs = all.filter((job) => job !== null);

    if (jobs.length < all.length && mayStillShow(listed.get(databaseId)!, now))
      onUnready(`run ${databaseId} has a job GitHub can't show yet`);

    return {
      databaseId,
      jobs,
      hidden: hiddenDeferral(listed.get(databaseId)!, checkSuite),
    };
  });

  const failed = jobsByRun
    .flatMap((run) => run.jobs)
    .filter((job) => job.conclusion === 'FAILURE');

  const annotated = await readNodes(
    ANNOTATIONS_QUERY,
    failed.map((job) => job.id),
    AnnotationsSchema,
    exec,
  );

  const errors = new Map(
    annotated.map(({ id, annotations }) => [
      id,
      annotations.nodes.flatMap(({ annotationLevel, message }) =>
        annotationLevel === 'FAILURE' ? [message] : [],
      ),
    ]),
  );

  for (const job of failed)
    if (isUnannotated(job, errors.get(job.id), now))
      onUnready(`the failed job ${job.id} has no error annotation yet`);

  return new Map(
    jobsByRun.map(({ databaseId, jobs, hidden }) => [
      databaseId,
      {
        attempts: [
          ...jobs.flatMap((job) => readAttempt(job, errors)),
          ...hidden,
        ].toSorted((a, b) => a.startedAt - b.startedAt),
        agentStarts: agentJobs(jobs).flatMap(({ startedAt }) =>
          startedAt === null ? [] : [startedAt],
        ),
        claim: claimOf(listed.get(databaseId)!, jobs, errors),
      },
    ]),
  );
}

/** Whether a run's jobs are worth a query: an old served run's own times will do. */
const needsJobs = (run: ListedRun, now: number): boolean => {
  if (run.conclusion === 'skipped') return false;

  return (
    run.conclusion !== 'success' || run.updated_at >= servedCountsSince(now)
  );
};

/** The recent runs, oldest first. Rejects on an unready job, unless `onUnready` lets it pass. */
export async function readRuns(
  now: number,
  exec: Exec = defaultCapture,
  onUnready: OnUnready = refuseUnready,
): Promise<PullfrogRun[]> {
  const { stdout } = await exec('gh', runListArgs(now - LOOKBACK_MS));
  const listed = parseLines(RunSchema, stdout).toSorted((a, b) => a.id - b.id);

  const jobs = await readJobs(
    listed.filter((run) => needsJobs(run, now)),
    now,
    exec,
    onUnready,
  );

  return listed.map((run) => {
    const served: Attempt[] =
      run.conclusion === 'success'
        ? [
            {
              startedAt: run.run_started_at,
              endedAt: run.updated_at,
              outcome: 'served',
            },
          ]
        : [];

    return {
      id: run.id,
      title: run.display_title,
      createdAt: run.created_at,
      startedAt: run.run_started_at,
      attempt: run.run_attempt,
      state: stateOf(run),
      ...(jobs.get(run.id) ?? {
        attempts: served,
        agentStarts: [],
        claim: 'none',
      }),
    };
  });
}

export async function rerun(
  runId: number,
  exec: Exec = defaultCapture,
): Promise<void> {
  await exec('gh', rerunArgs(runId));
}
