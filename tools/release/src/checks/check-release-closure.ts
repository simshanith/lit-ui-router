#!/usr/bin/env node
// Every member a release lane runs in must be inside the closure `setup --release` installs.
import { glob, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { requireEnv } from '../lib/env.core.ts';
import { defaultCapture, defaultExec } from '@tools/shared/exec.ts';
import {
  type ClosureRule,
  filterArgs,
  formatMissing,
  missingFromClosure,
  plannedScriptPackages,
  publishNpmDryRunArgs,
  releaseInstallTaskDirs,
  selectedNames,
  unselectedWorkspaceEdges,
} from './check-release-closure.core.ts';
import { workspaceRoot } from '@tools/bootstrap/root.ts';
import {
  isPublishable,
  loadWorkspace,
  type Member,
} from '@tools/pnpm/workspace.ts';

const CHECK = 'check-release-closure';

const FIX = 'widen RELEASE_CLOSURE in .config/mise/config.toml';

const hasScript = (task: string) => (member: Member) =>
  member.manifest?.scripts?.[task] !== undefined;

const hasDevDep = (dep: string) => (member: Member) =>
  member.manifest?.devDependencies?.[dep] !== undefined;

const RULES: (ClosureRule & { select: (member: Member) => boolean })[] = [
  {
    need: 'the release tool',
    select: (member) => member.name === '@tools/release',
    why: `every release lane runs its scripts; ${FIX}`,
  },
  {
    need: 'publishable packages',
    select: isPublishable,
    why: `release-signals builds and packs them through @tools/release#pack:all, and only a remote-cache hit hides a missing toolchain; ${FIX}`,
  },
  {
    need: 'release-it devDependencies',
    select: hasDevDep('release-it'),
    why: `bump-version and publish-gh run \`pnpm --filter <pkg> exec release-it\`; ${FIX}`,
  },
  {
    need: 'typecheck:peer-floor packages',
    select: hasScript('typecheck:peer-floor'),
    why: `the peer-floor check runs and the bump gate run the script via turbo, and a failed spawn reads as a stale floor; ${FIX}`,
  },
];

const PUBLISH_NPM: ClosureRule = {
  need: 'the publish-npm turbo graph',
  why: `publish-npm runs \`turbo run <pkg>#build\` and reconcile's @tools/release#pack:all, and package-qualified edges reach members no manifest names; ${FIX}`,
};

/** Directories of the member tasks the `setup --release` jobs run, across every workflow. */
const releaseTaskDirs = async (): Promise<Set<string>> => {
  const dirs = new Set<string>();

  for await (const file of glob('.github/workflows/*.{yml,yaml}', {
    cwd: workspaceRoot,
  })) {
    const workflow = await readFile(join(workspaceRoot, file), 'utf8');

    for (const dir of releaseInstallTaskDirs(workflow)) dirs.add(dir);
  }

  return dirs;
};

const main = async (): Promise<void> => {
  const closure = requireEnv(process.env, 'RELEASE_CLOSURE');

  const [{ members }, { stdout }] = await Promise.all([
    loadWorkspace(workspaceRoot),
    defaultExec(
      'pnpm',
      ['ls', '-r', ...filterArgs(closure), '--depth', '-1', '--json'],
      { cwd: workspaceRoot },
    ),
  ]);

  const selected = selectedNames(stdout);

  const taskDirs = await releaseTaskDirs();

  const rules = [
    ...RULES,
    {
      need: 'members whose mise tasks the release workflows run',
      select: ({ dir }: Member) => taskDirs.has(dir),
      why: `a job that installs with \`setup --release\` runs their scripts, which resolve only what it linked; ${FIX}`,
    },
  ];

  const publishable = members
    .filter(isPublishable)
    .map((member) => member.name);

  // root-anchored: turbo narrows a run to the package it is invoked from
  const plan = await defaultCapture(
    'turbo',
    publishNpmDryRunArgs(publishable),
    {
      cwd: workspaceRoot,
    },
  );

  let failed = false;

  for (const rule of rules) {
    const required = members.filter(rule.select).map((member) => member.name);

    if (required.length === 0) {
      // the invariant is vacuous if nothing matches; that's a wiring bug, not a pass
      console.error(`${CHECK}: no member selects for ${rule.need}`);
      failed = true;
      continue;
    }

    const missing = missingFromClosure(required, selected);

    if (missing.length > 0) {
      console.error(`${CHECK}: ${formatMissing(rule, missing)}`);
      failed = true;
      continue;
    }

    console.log(`${CHECK}: ${rule.need}: ${required.length} selected`);
  }

  const planned = plannedScriptPackages(plan.stdout);

  const unplanned = missingFromClosure(planned, selected);

  if (planned.length === 0) {
    console.error(`${CHECK}: turbo planned no script for ${PUBLISH_NPM.need}`);
    failed = true;
  } else if (unplanned.length > 0) {
    console.error(`${CHECK}: ${formatMissing(PUBLISH_NPM, unplanned)}`);
    failed = true;
  } else {
    console.log(`${CHECK}: ${PUBLISH_NPM.need}: ${planned.length} selected`);
  }

  const edges = unselectedWorkspaceEdges(members, selected);

  if (edges.length > 0) {
    console.error(
      `${CHECK}: workspace dependencies outside RELEASE_CLOSURE: ${edges.join(', ')}: a selected member cannot resolve them; ${FIX}`,
    );
    failed = true;
  } else {
    console.log(
      `${CHECK}: workspace dependencies: ${selected.length} selected, none outside`,
    );
  }

  if (failed) process.exitCode = 1;
};

if (import.meta.main) await main();
