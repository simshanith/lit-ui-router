// Reads recent Pullfrog runs through gh, as argv arrays tests assert through an
// injectable Exec, and says how each attempt ended. One listing and two GraphQL
// queries cover up to 100 runs. Anything unreadable throws: a refusal that went
// missing would read as a clear back-off.

import { defaultCapture, type Exec } from '@tools/shared/exec.ts';
import * as v from 'valibot';

import {
  LOOKBACK_MS,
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
  checkSuite: v.object({ checkRuns: wholeList(JobSchema) }),
});

const AnnotationsSchema = v.object({
  id: v.string(),
  // A failed job always has one; none means they are not readable yet
  annotations: v.pipe(
    wholeList(
      v.object({
        annotationLevel: v.nullable(v.string()),
        message: v.string(),
      }),
    ),
    v.check(({ nodes }) => nodes.length > 0, 'a failed job has no annotations'),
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

/** The jobs of every attempt; a job is a check run in its workflow run's check suite. */
export const JOBS_QUERY = `query($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on WorkflowRun {
      databaseId
      checkSuite {
        checkRuns(first: 100, filterBy: { checkType: ALL }) {
          pageInfo { hasNextPage }
          nodes { id name conclusion startedAt completedAt }
        }
      }
    }
  }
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

const isFailedJob = (job: Job): boolean =>
  job.conclusion === 'FAILURE' &&
  (job.name === AGENT_JOB || job.name === GATE_JOB);

/** What a finished job says about the limit; `undefined` when it says nothing and its run went on. */
const outcomeOf = (
  job: Job,
  errors: readonly string[],
): Outcome | undefined => {
  if (job.name === GATE_JOB) {
    if (job.conclusion === 'CANCELLED') return 'other';

    return errors.some((message) => message.startsWith(DEFERRED_PREFIX))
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

/** Every attempt of each run, oldest first, by run id. */
async function readAttempts(
  runs: readonly ListedRun[],
  exec: Exec,
): Promise<Map<number, Attempt[]>> {
  const jobsByRun = await readNodes(
    JOBS_QUERY,
    runs.map((run) => run.node_id),
    JobsSchema,
    exec,
  );

  const failed = jobsByRun
    .flatMap((run) => run.checkSuite.checkRuns.nodes)
    .filter(isFailedJob);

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

  return new Map(
    jobsByRun.map(({ databaseId, checkSuite }) => [
      databaseId,
      checkSuite.checkRuns.nodes
        .flatMap((job) => readAttempt(job, errors))
        .toSorted((a, b) => a.startedAt - b.startedAt),
    ]),
  );
}

const stateOf = (run: ListedRun): PullfrogRun['state'] => {
  if (run.status !== 'completed') return 'in-flight';

  return run.conclusion === 'failure' ? 'failed' : 'done';
};

/** The recent runs, oldest first. A lookback of served runs costs the listing alone. */
export async function readRuns(
  now: number,
  exec: Exec = defaultCapture,
): Promise<PullfrogRun[]> {
  const { stdout } = await exec('gh', runListArgs(now - LOOKBACK_MS));
  const listed = parseLines(RunSchema, stdout).toSorted((a, b) => a.id - b.id);

  const attempts = await readAttempts(
    listed.filter(
      ({ conclusion }) => conclusion !== 'success' && conclusion !== 'skipped',
    ),
    exec,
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
      attempt: run.run_attempt,
      state: stateOf(run),
      attempts: attempts.get(run.id) ?? served,
    };
  });
}

export async function rerun(
  runId: number,
  exec: Exec = defaultCapture,
): Promise<void> {
  await exec('gh', rerunArgs(runId));
}
