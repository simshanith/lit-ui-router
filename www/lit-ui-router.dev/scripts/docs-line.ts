import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';

import * as v from 'valibot';

import { PACKAGES } from '../catalog/packages.ts';
import { elementReference } from '../catalog/references.ts';
import { REDIRECTS } from '../catalog/redirects.ts';
import {
  LINE_BUILD,
  type LineBuild,
  siteIn,
} from '../.vitepress/line-build.ts';
import { lineVersion } from '../.vitepress/lines.ts';
import { redirectLines } from '../.vitepress/redirects.ts';
import {
  bakeCanonicals,
  finishLine,
  lineCanonicalPath,
  lineLinkProblems,
  splitLineId,
} from '../.vitepress/snapshot.ts';
import type { SnapshotLine } from '../worker/snapshot.ts';

const PACKAGE = join(import.meta.dirname, '..');

const Peers = v.optional(v.record(v.string(), v.string()), {});

/** The shortest version an install command needs to stay on a release's major, or on its minor in 0.x. */
const pinOf = (version: string): string =>
  (/^0\.\d+|^\d+/.exec(version) ?? [version])[0];

/** The version an install command on a line names for the package and each catalog package it peers on, at the newest range. */
export function installPins(
  name: string,
  version: string,
  peers: Readonly<Record<string, string>>,
): LineBuild['pins'] {
  const ours = PACKAGES.flatMap(({ name: peer }): [string, string][] => {
    const range = peers[peer]?.split('||').at(-1)?.trim();

    return range ? [[peer, pinOf(range.replace(/^[\^~>=]+\s*/, ''))]] : [];
  });

  return { [name]: pinOf(version), ...Object.fromEntries(ours) };
}

/** Builds a line's pages with this checkout's theme into an empty `out`, and keeps only what the line serves. */
export async function buildLine(
  build: LineBuild,
  line: SnapshotLine,
  out: string,
): Promise<void> {
  await rm(out, { recursive: true, force: true });

  // Vite names pages by real path, and VitePress compares them with this one.
  const checkout = realpathSync(build.checkout);

  execFileSync(
    'pnpm',
    ['exec', 'vitepress', 'build', 'line', '--outDir', out],
    {
      cwd: PACKAGE,
      stdio: 'inherit',
      env: {
        ...process.env,
        [LINE_BUILD]: JSON.stringify({ ...build, checkout }),
      },
    },
  );
  finishLine(out, line);
}

/** Generates a package's reference, and the manifest its custom elements page reads, in a set-up checkout of the tag, then builds its line. */
export async function buildLineAt(
  checkout: string,
  line: SnapshotLine,
  tag: string,
  out: string,
): Promise<void> {
  const { package: name, line: id } = splitLineId(line.id) ?? {};

  if (!name || !id) throw new Error(`${line.id}: not a package line`);

  execFileSync(
    'mise',
    [
      'exec',
      '--',
      'turbo',
      'run',
      'docs:api',
      ...(elementReference(name) ? ['build:custom-elements'] : []),
      `--filter=${name}`,
    ],
    { cwd: checkout, stdio: 'inherit' },
  );

  if (!existsSync(join(siteIn(checkout), 'reference', name)))
    throw new Error(`${tag}: no reference/${name} in its docs`);

  const version = lineVersion({ tag });

  // The registry's copy: the tag's own manifest names its peers through the workspace's catalogs.
  const published: unknown = JSON.parse(
    execFileSync(
      'npm',
      ['view', `${name}@${version}`, 'peerDependencies', '--json'],
      { encoding: 'utf8' },
    ) || '{}',
  );

  const router = v.parse(
    v.object({ version: v.string() }),
    JSON.parse(
      readFileSync(
        join(checkout, 'packages/lit-ui-router/package.json'),
        'utf8',
      ),
    ),
  );

  await buildLine(
    {
      line: {
        package: name,
        id,
        tag,
        router: Number.parseInt(router.version, 10),
      },
      checkout,
      // Newer npm wraps the one answer in an array.
      pins: installPins(name, version, v.parse(Peers, [published].flat()[0])),
    },
    line,
    out,
  );
}

/** Points a built line's canonicals at the main build's pages, and fails on a link that names nothing. */
export async function bakeLine(root: string, mainBuild: string): Promise<void> {
  const redirects = redirectLines(REDIRECTS);

  await bakeCanonicals(root, mainBuild, redirects, lineCanonicalPath);

  const problems = await lineLinkProblems(root, mainBuild, redirects);

  if (problems.length > 0) throw new Error(problems.join('\n'));
}
