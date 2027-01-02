#!/usr/bin/env node
// Backs Pullfrog runs off OpenCode's free-model limit, and caps them (see README.md).
//
// Usage: pullfrog-backoff.ts gate [--json | --json-out <file>]
//        pullfrog-backoff.ts drain [--dry-run] [--json | --json-out <file>]
//
// env: GH_TOKEN, and GH_REPO outside a checkout; `gate` reads GITHUB_RUN_ID, to leave
//      its own run out of the cap, and writes `deferred` to GITHUB_OUTPUT.
import { parseArgs } from 'node:util';

import {
  jsonOutput,
  withoutJsonFlags,
  writeJsonOutput,
  type JsonOutput,
} from '@tools/cli/json-output.ts';
import { messageOf } from '@tools/shared/errors.ts';
import { logError, logWarning, runMain, setOutput } from '@tools/shared/gha.ts';
import { ensureGh } from '@tools/shared/gh.ts';

import {
  backoffAt,
  MAX_IN_FLIGHT,
  MAX_PER_HOUR,
  mayRun,
  planDrain,
  roomAt,
  type Backoff,
  type DrainPlan,
  type Room,
  type Verdict,
} from './backoff.ts';
import { DEFERRED_PREFIX, readRuns, rerun } from './runs.ts';

const usage =
  'usage: pullfrog-backoff.ts <gate | drain [--dry-run]> [--json | --json-out <file>]';

const utc = (time: number): string => new Date(time).toISOString();

const describeBackoff = (backoff: Backoff): string =>
  backoff.kind === 'clear'
    ? 'no refusal since the last reset or served run'
    : `${backoff.refusals} refusal(s) in a row, next call from ${utc(backoff.until)}`;

const describeRoom = ({ inFlight, lastHour }: Room): string =>
  `${inFlight} of ${MAX_IN_FLIGHT} reviews at once, ${lastHour} of ${MAX_PER_HOUR} in the last hour`;

/** Why a run is deferred, and when it reruns. */
const describeDeferral = (
  verdict: Exclude<Verdict, { kind: 'run' | 'give-up' }>,
  room: Room,
): string =>
  verdict.kind === 'wait'
    ? `OpenCode's free model is refusing runs. This run reruns by itself after ${utc(verdict.until)}`
    : `too many reviews (${describeRoom(room)}). This run reruns by itself when there is room`;

/** What `--json` prints: the plan, or the gate's state and verdict. */
type Report = DrainPlan | { backoff: Backoff; room: Room; verdict: Verdict };

const toJson = (value: Report): string => `${JSON.stringify(value, null, 2)}\n`;

/**
 * Defers the run: the `deferred` output holds the agent job back, and exit 1 leaves
 * the run red to be rerun. Any breakage lets it through: a refusal costs less than a lost review.
 */
async function gate(now: number, output: JsonOutput): Promise<void> {
  try {
    await ensureGh();

    const runs = await readRuns(now, undefined, (message) => {
      logWarning(`${message}; a refusal may be missing`);
    });

    const backoff = backoffAt(runs, now);
    const room = roomAt(runs, now, Number(process.env.GITHUB_RUN_ID));
    const verdict = mayRun(backoff, room, now);
    await writeJsonOutput(output, toJson({ backoff, room, verdict }));
    console.error(`pullfrog-backoff: ${describeBackoff(backoff)}`);
    console.error(`pullfrog-backoff: ${describeRoom(room)}`);

    if (verdict.kind === 'run') return;

    await setOutput('deferred', 'true');

    logError(
      `${DEFERRED_PREFIX}${describeDeferral(verdict, room)}; don't ask again.`,
    );

    process.exitCode = 1;
  } catch (error: unknown) {
    logWarning(`back-off check failed, running anyway: ${messageOf(error)}`);
  }
}

const describeVerdict = (verdict: Verdict): string =>
  verdict.kind === 'give-up'
    ? `given up (${verdict.reason}); rerun it by hand`
    : verdict.kind;

/** Reruns what is due. A failed read throws and reruns nothing: it could hide a refusal. */
async function drain(
  now: number,
  dryRun: boolean,
  output: JsonOutput,
): Promise<void> {
  await ensureGh();

  const plan = planDrain(await readRuns(now), now);
  await writeJsonOutput(output, toJson(plan));
  console.error(`pullfrog-backoff: ${describeBackoff(plan.backoff)}`);
  console.error(`pullfrog-backoff: ${describeRoom(plan.room)}`);

  for (const { run, verdict } of plan.waiting)
    console.error(
      `  ${run.id} (attempt ${run.attempt}) ${run.title}: ${describeVerdict(verdict)}`,
    );

  for (const { id, title } of plan.rerun) {
    console.error(`${dryRun ? 'Would rerun' : 'Rerunning'} ${id}: ${title}`);

    if (dryRun) continue;

    try {
      await rerun(id);
    } catch (error: unknown) {
      logWarning(`could not rerun ${id}: ${messageOf(error)}`);
    }
  }
}

const main = async (argv: readonly string[]): Promise<void> => {
  const output = jsonOutput(argv);

  const { values, positionals } = parseArgs({
    args: withoutJsonFlags(argv),
    allowPositionals: true,
    options: { 'dry-run': { type: 'boolean', default: false } },
  });

  const [command, ...extra] = positionals;
  const now = Date.now();

  if (extra.length === 0 && command === 'gate' && !values['dry-run']) {
    await gate(now, output);

    return;
  }

  if (extra.length === 0 && command === 'drain') {
    await drain(now, values['dry-run'], output);

    return;
  }

  console.error(usage);
  process.exitCode = 2;
};

if (import.meta.main) runMain(() => main(process.argv.slice(2)));
