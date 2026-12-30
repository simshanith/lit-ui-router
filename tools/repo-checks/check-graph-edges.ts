// Each rule's consumer task must order on `<member>#<producerTask>` for every
// member the selector picks, or a new member silently falls out of the graph.
// `with` is held to persistent tasks: a finite parent's sidecars die with it.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import {
  auditCoverageSplit,
  type EdgeRule,
  formatMissing,
  missingEdges,
} from './graph-edges.core.ts';
import {
  declaredLanes,
  nonPersistentWith,
  planFailure,
  plannedTaskIds,
  resolvedTaskDeps,
  splitTaskId,
} from './turbo.ts';
import { workspaceRoot } from '@tools/bootstrap/root.ts';
import {
  isPublishable,
  isRootMember,
  loadWorkspace,
  type Member,
} from '@tools/pnpm/workspace.ts';

const CHECK = 'check-graph-edges';

const hasScript = (task: string) => (member: Member) =>
  member.manifest?.scripts?.[task] !== undefined;

// `packages/*` itself, published or private; `packages/shared/*` is inlined source with no dist of its own.
const isTopLevelPackage = (member: Member) =>
  /^packages\/[^/]+$/.test(member.dir);

const RULES: (EdgeRule & { select: (member: Member) => boolean })[] = [
  ...[
    '@www/lit-ui-router.dev#build',
    '@www/lit-ui-router.dev#typecheck:tsc',
    '@www/lit-ui-router.dev#docs',
  ].map((consumer) => ({
    consumer,
    producerTask: 'docs:api',
    select: hasScript('docs:api'),
    why: 'every docs:api producer writes into www/lit-ui-router.dev/api and @www/lit-ui-router.dev imports none of them, so add the line to www/lit-ui-router.dev/turbo.json',
  })),
  {
    consumer: '@tools/release#pack:all',
    producerTask: 'build',
    select: isPublishable,
    why: 'check:pack, check:exports and check:published-diff hash packed packages through this edge, so an unlisted publishable package gets stale cached verdicts; add the line to tools/release/turbo.json',
  },
  {
    consumer: '@tools/repo-checks#check:knip',
    producerTask: 'build',
    select: isTopLevelPackage,
    why: "knip follows imports into each package's dist, so an unlisted package's stale dist can hide an unused dependency behind a cached pass; add the line to tools/repo-checks/turbo.json",
  },
  {
    consumer: '//#lint:templates',
    producerTask: 'build:types',
    select: (member) =>
      isPublishable(member) && hasScript('build:types')(member),
    why: 'the template checker resolves cross-package imports to dist d.ts, so an unbuilt package hides template errors against its elements; add the line to turbo.json',
  },
  {
    consumer: '//#lint:doc-examples',
    producerTask: 'build:types',
    select: (member) =>
      isPublishable(member) && hasScript('build:types')(member),
    why: "the doc-example checker resolves each example's imports to dist d.ts, so an unbuilt package checks examples against stale or missing types; add the line to turbo.json",
  },
  {
    consumer: '//#lint:md-examples',
    producerTask: 'build:types',
    // a private package's README fences import its dist d.ts too
    select: (member) =>
      (isPublishable(member) || isTopLevelPackage(member)) &&
      hasScript('build:types')(member),
    why: "the Markdown fence checker resolves each fence's imports to dist d.ts, so an unbuilt package checks fences against stale or missing types; add the line to turbo.json",
  },
];

const main = async (): Promise<void> => {
  const { members } = await loadWorkspace(workspaceRoot);

  // Every declared lane the ci:* graphs never reach must still plan. turbo
  // rejects an invalid edge — `dependsOn` onto a persistent task — for the whole
  // run before any task starts, but it validates only the subgraph a run names,
  // so a lane CI never invokes is checked nowhere: `turbo run e2e` was unusable
  // until #695 because CI never named it. The test:e2e:* suites are in this set
  // too — CI reaches them through the //:test_e2e mise umbrella, which starts
  // their dev server, so no ci:* graph names them.
  // Derived rather than listed, so a lane added to turbo.json and not to CI joins
  // this set on its own instead of waiting for someone to remember it.

  // turbo's CI graph entry points — build-test-run.yml runs these through mise's
  // `ci` / `ci_main`, and `ci` is turbo's back-compat alias of ci:pull_request, so
  // naming it covers both. Deliberately not every turbo call CI makes: a few mise
  // tasks invoke a lane directly (release-signals drives resolve:published and
  // check:published-diff). That only errs by leaving those lanes in the derived
  // set, where they get plan-checked anyway — the direction that costs nothing. A
  // name that is not a task fails the dry run instead of shrinking the set.
  const CI_LANES = ['ci', 'ci:main'];

  const configs = (
    await Promise.all(
      [...new Set(['.', ...members.map((member) => member.dir)])].map(
        async (dir) => {
          const path = join(dir, 'turbo.json');

          const text = await readFile(join(workspaceRoot, path), 'utf8').catch(
            () => undefined,
          );

          return text === undefined ? undefined : { path, text };
        },
      ),
    )
  ).filter((config) => config !== undefined);

  const sidecars = nonPersistentWith(configs);

  if (sidecars.length > 0) {
    console.error(
      `${CHECK}: \`with\` on a non-persistent task; turbo kills the sidecar when the task exits, uncounted as a failure. Make the task an umbrella with dependsOn instead:\n  ${sidecars.join('\n  ')}`,
    );
    process.exitCode = 1;

    return;
  }

  console.log(`${CHECK}: \`with\` appears on persistent tasks only`);

  const declared = declaredLanes(configs.map(({ text }) => text));

  const ciTaskIds = await plannedTaskIds(CI_LANES);
  const covered = new Set([...ciTaskIds].map((id) => splitTaskId(id)[1]));

  const unrun = [...declared].filter((lane) => !covered.has(lane)).sort();

  if (unrun.length === 0) {
    // the ci:* graphs cannot reach every lane; an empty set means the derivation
    // broke, not that everything is covered
    console.error(`${CHECK}: no unrun lanes found — the derivation is wrong`);
    process.exitCode = 1;

    return;
  }

  const failure = await planFailure(unrun);

  if (failure !== undefined) {
    console.error(
      `${CHECK}: turbo cannot plan ${unrun.join(', ')}:\n${failure}`,
    );
    process.exitCode = 1;

    return;
  }

  console.log(`${CHECK}: ${unrun.length} lanes outside ci:* plan`);

  let failed = false;

  for (const rule of RULES) {
    const selected = members.filter(rule.select).map((member) => member.name);

    if (selected.length === 0) {
      // the invariant is vacuous if nothing matches; that's a wiring bug, not a pass
      console.error(
        `${CHECK}: ${rule.consumer}: no member selects for ${rule.producerTask}`,
      );
      failed = true;
      continue;
    }

    const missing = missingEdges(
      selected,
      rule.producerTask,
      await resolvedTaskDeps(rule.consumer),
    );

    if (missing.length > 0) {
      console.error(`${CHECK}: ${formatMissing(rule, missing)}`);
      failed = true;
      continue;
    }

    console.log(
      `${CHECK}: ${rule.consumer} orders on ${selected.length} ${rule.producerTask} producers`,
    );
  }

  const coverageMembers = members
    .filter(
      (member) => !isRootMember(member) && hasScript('test:coverage')(member),
    )
    .map((member) => member.name);

  const { missingCoverage, duplicateTest } = auditCoverageSplit(
    coverageMembers,
    ciTaskIds,
  );

  if (missingCoverage.length > 0) {
    console.error(
      `${CHECK}: ci does not plan test:coverage for ${missingCoverage.join(', ')}: override \`test:ci\` to depend on \`test:coverage\` in each package's turbo.json`,
    );
    failed = true;
  }

  if (duplicateTest.length > 0) {
    console.error(
      `${CHECK}: ci plans both test and test:coverage for ${duplicateTest.join(', ')}: override \`test:ci\` to depend on \`test:coverage\` only`,
    );
    failed = true;
  }

  if (missingCoverage.length === 0 && duplicateTest.length === 0) {
    console.log(
      `${CHECK}: ci runs test:coverage (without duplicating test) for ${coverageMembers.length} coverage packages`,
    );
  }

  if (failed) process.exitCode = 1;
};

if (import.meta.main) await main();
