#!/usr/bin/env node
// Backs Pullfrog runs off OpenCode's free-model limit (see README.md).
//
// Usage: pullfrog-backoff.ts gate [--json | --json-out <file>]
//        pullfrog-backoff.ts drain [--dry-run] [--json | --json-out <file>]
//
// env: GH_TOKEN, and GH_REPO outside a checkout.
import { parseArgs } from 'node:util';

import {
  jsonOutput,
  withoutJsonFlags,
  writeJsonOutput,
  type JsonOutput,
} from '@tools/cli/json-output.ts';
import { messageOf } from '@tools/shared/errors.ts';
import { logError, logWarning } from '@tools/shared/gha.ts';
import { ensureGh } from '@tools/shared/gh.ts';

import {
  backoffAt,
  mayRun,
  planDrain,
  type Backoff,
  type DrainPlan,
  type Verdict,
} from './backoff.ts';
import { readRuns, rerun } from './runs.ts';

const usage =
  'usage: pullfrog-backoff.ts <gate | drain [--dry-run]> [--json | --json-out <file>]';

const utc = (time: number): string => new Date(time).toISOString();

const describeBackoff = (backoff: Backoff): string =>
  backoff.kind === 'clear'
    ? 'no refusal since the last reset or served run'
    : `${backoff.refusals} refusal(s) in a row, next call from ${utc(backoff.until)}`;

/** What `--json` prints: the plan, or the gate's state and verdict. */
type Report = DrainPlan | { backoff: Backoff; verdict: Verdict };

const toJson = (value: Report): string => `${JSON.stringify(value, null, 2)}\n`;

/** Exits 1 to defer the run. Any breakage lets it through: a refusal costs less than a lost review. */
async function gate(now: number, output: JsonOutput): Promise<void> {
  try {
    await ensureGh();

    const backoff = backoffAt(await readRuns(now), now);
    const verdict = mayRun(backoff, now);
    await writeJsonOutput(output, toJson({ backoff, verdict }));
    console.error(`pullfrog-backoff: ${describeBackoff(backoff)}`);

    if (verdict.kind === 'run') return;

    logError(
      `Deferred: OpenCode's free model is refusing runs. This run reruns by itself after ${utc(verdict.until)}; don't ask again.`,
    );

    process.exitCode = 1;
  } catch (error: unknown) {
    logWarning(`back-off check failed, running anyway: ${messageOf(error)}`);
  }
}

async function drain(
  now: number,
  dryRun: boolean,
  output: JsonOutput,
): Promise<void> {
  await ensureGh();

  const plan = planDrain(await readRuns(now), now);
  await writeJsonOutput(output, toJson(plan));
  console.error(`pullfrog-backoff: ${describeBackoff(plan.backoff)}`);

  for (const { run, verdict } of plan.waiting)
    console.error(
      `  ${run.id} (attempt ${run.attempt}) ${run.title}: ${verdict.kind}`,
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

if (import.meta.main) await main(process.argv.slice(2));
