// Pure logic for check-release-closure.ts, which owns the IO.

import * as v from 'valibot';
import { parse } from 'yaml';

/** Members a release lane needs installed, and which lane needs them. */
export type ClosureRule = {
  need: string;
  /** Why these members. */
  why: string;
};

/** The filter string as pnpm argv: whitespace-split, empty tokens dropped. */
export function filterArgs(filter: string): string[] {
  return filter.split(/\s+/u).filter((token) => token !== '');
}

const ListedProjectSchema = v.object({ name: v.string() });

/** Project names from `pnpm ls -r --depth -1 --json`. */
export function selectedNames(json: string): string[] {
  const parsed: unknown = JSON.parse(json);

  if (!Array.isArray(parsed)) {
    throw new Error('pnpm ls --json did not return an array');
  }

  const projects: unknown[] = parsed;

  return projects.map((project) => {
    if (!v.is(ListedProjectSchema, project)) {
      throw new Error('pnpm ls --json project without a name');
    }

    return project.name;
  });
}

/** Required member names absent from the install selection. */
export function missingFromClosure(
  required: readonly string[],
  selected: readonly string[],
): string[] {
  const installed = new Set(selected);

  return required.filter((name) => !installed.has(name)).sort();
}

/** Error text naming the members the filter leaves out. */
export function formatMissing(
  rule: ClosureRule,
  missing: readonly string[],
): string {
  return `${rule.need} outside RELEASE_CLOSURE: ${missing.join(', ')}: ${rule.why}`;
}

/** As much of a workflow as this check reads. */
type Workflow = { jobs?: Record<string, { steps?: { run?: string }[] }> };

const RELEASE_INSTALL = /\bmise run setup --release\b/u;

const MEMBER_TASK = /\bmise run ["']?\/\/(?<dir>[^:\s"']+):/gu;

/** Directories of the `mise run //<dir>:<task>` steps in jobs that install with `setup --release`, sorted. */
export function releaseInstallTaskDirs(workflow: string): string[] {
  // SAFETY: actionlint holds workflows to the Actions schema, which Workflow subsets
  const { jobs = {} } = parse(workflow) as Workflow;

  const dirs = Object.values(jobs)
    .map(({ steps = [] }) => steps.map(({ run = '' }) => run).join('\n'))
    .filter((script) => RELEASE_INSTALL.test(script))
    .flatMap((script) =>
      [...script.matchAll(MEMBER_TASK)].flatMap(
        ({ groups }) => groups?.dir ?? [],
      ),
    );

  return [...new Set(dirs)].sort();
}

/** Dependency fields pnpm links a workspace member through. */
const DEP_FIELDS = [
  'dependencies',
  'devDependencies',
  'optionalDependencies',
  'peerDependencies',
] as const;

/** A workspace member's name and the dependency fields of its manifest. */
export type EdgeMember = {
  name: string;
  manifest?: Partial<
    Record<(typeof DEP_FIELDS)[number], Record<string, string>>
  >;
};

/**
 * `dependent -> dependency` workspace edges out of the selection, sorted. Edges
 * are matched by name, not protocol, so a specifier pnpm's `...` filter skips
 * still counts.
 */
export function unselectedWorkspaceEdges(
  members: readonly EdgeMember[],
  selected: readonly string[],
): string[] {
  const names = new Set(members.map((member) => member.name));
  const installed = new Set(selected);
  const edges = new Set<string>();

  for (const member of members) {
    if (!installed.has(member.name)) continue;

    for (const field of DEP_FIELDS) {
      for (const dep of Object.keys(member.manifest?.[field] ?? {})) {
        if (names.has(dep) && !installed.has(dep)) {
          edges.add(`${member.name} -> ${dep}`);
        }
      }
    }
  }

  return [...edges].sort();
}

/** The task reconcile restores; its graph folds in every publishable build. */
const PACK_ALL_TASK = '@tools/release#pack:all';

/** turbo argv planning publish-npm's builds plus reconcile's pack:all, without running them. */
export function publishNpmDryRunArgs(publishable: readonly string[]): string[] {
  return [
    'run',
    PACK_ALL_TASK,
    ...publishable.map((name) => `${name}#build`),
    '--dry-run=json',
  ];
}

/** turbo's `command` for a task no package script backs. */
const NO_SCRIPT = '<NONEXISTENT>';

type DryRunPlan = { tasks?: { package?: string; command?: string }[] };

const isPackageName = (name: string | undefined): name is string =>
  typeof name === 'string';

/** Packages whose scripts a `turbo run --dry-run=json` plan would spawn, sorted. */
export function plannedScriptPackages(json: string): string[] {
  // SAFETY: optional fields only; `tasks` and each entry are checked below
  const { tasks } = JSON.parse(json) as DryRunPlan;

  if (!Array.isArray(tasks)) {
    throw new Error('turbo --dry-run=json did not return a task list');
  }

  const packages = new Set<string>();

  for (const { package: name, command } of tasks) {
    if (!isPackageName(name)) {
      throw new Error('turbo --dry-run=json task without a package');
    }

    if (command !== NO_SCRIPT) packages.add(name);
  }

  return [...packages].sort();
}
