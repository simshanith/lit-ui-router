import { execFileSync } from 'node:child_process';

import { type Catalogs, catalogOf } from '@tools/pnpm/catalog.ts';
import { catalogsOf } from '@tools/pnpm/workspace.ts';
import { parseWorkspaceManifest } from '@tools/pnpm/workspace-yaml.ts';

export const WORKSPACE_FILE = 'pnpm-workspace.yaml';

// devDependencies never reach the packed manifest, so their catalogs can't change a release.
const SHIPPED_FIELDS = [
  'dependencies',
  'peerDependencies',
  'optionalDependencies',
] as const;

/** The manifest fields whose `catalog:` specs reach the packed manifest. */
type ShippedDependencies = Partial<
  Record<(typeof SHIPPED_FIELDS)[number], Record<string, string>>
>;

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/**
 * The `[catalog, dependency]` pairs a package's shipped fields resolve through
 * `catalog:`; the unnamed catalog is `default`, per pnpm.
 */
function consumedCatalogEntries(
  manifest: ShippedDependencies,
): Array<[string, string]> {
  return SHIPPED_FIELDS.flatMap((field) =>
    Object.entries(manifest[field] ?? {}).flatMap(
      ([name, spec]): Array<[string, string]> => {
        const catalog = catalogOf(spec);

        return catalog === undefined ? [] : [[catalog, name]];
      },
    ),
  );
}

/** `path` at `rev`, or undefined when either is missing there; `./` paths are relative to `cwd`. */
export function showAt(
  cwd: string,
  rev: string,
  path: string,
): string | undefined {
  try {
    return git(cwd, 'show', `${rev}:${path}`);
  } catch {
    // a root commit, or a revision that predates the file
    return undefined;
  }
}

/** The workspace catalogs at `rev`; none when the file is absent there. */
export function catalogsAt(cwd: string, rev: string): Catalogs {
  const source = showAt(cwd, rev, WORKSPACE_FILE);

  return catalogsOf(
    source === undefined
      ? undefined
      : parseWorkspaceManifest(source, `${rev}:${WORKSPACE_FILE}`),
  );
}

/**
 * Whether a commit changed a catalog entry the package at `cwd` ships. The
 * manifest is the one at the commit: a later commit may point a dependency at
 * another catalog.
 */
export function changesConsumedEntry(cwd: string, hash: string): boolean {
  const manifest = showAt(cwd, hash, './package.json');

  if (manifest === undefined) return false;

  const before = catalogsAt(cwd, `${hash}^`);
  const after = catalogsAt(cwd, hash);

  return consumedCatalogEntries(
    // SAFETY: a package.json is a JSON object and every declared field is optional
    JSON.parse(manifest) as ShippedDependencies,
  ).some(
    ([catalog, name]) => before[catalog]?.[name] !== after[catalog]?.[name],
  );
}

type CommitSkip = (commit: { hash?: string | null }) => boolean;

/**
 * Builds the writer's `skip` predicate for the package at `cwd`: a commit the
 * path filter admitted only through the workspace file is skipped unless it
 * changed an entry the package's shipped fields consume.
 */
export function createCatalogCommitSkip(cwd: string): CommitSkip {
  const verdicts = new Map<string, boolean>();

  function skip(hash: string): boolean {
    const touchesPackage =
      git(
        cwd,
        'diff-tree',
        '--no-commit-id',
        '--name-only',
        '-r',
        '--root',
        hash,
        '--',
        '.',
      ).trim() !== '';

    return !touchesPackage && !changesConsumedEntry(cwd, hash);
  }

  return (commit) => {
    const { hash } = commit;

    if (!hash) return false;

    let verdict = verdicts.get(hash);

    if (verdict === undefined) {
      verdict = skip(hash);
      verdicts.set(hash, verdict);
    }

    return verdict;
  };
}

const skips = new Map<string, CommitSkip>();

/** The writer's `skip` for the package release-it runs in (its cwd). */
export function skipUnconsumedCatalogCommit(commit: {
  hash?: string | null;
}): boolean {
  const cwd = process.cwd();
  let skip = skips.get(cwd);

  if (skip === undefined) {
    skip = createCatalogCommitSkip(cwd);
    skips.set(cwd, skip);
  }

  return skip(commit);
}
