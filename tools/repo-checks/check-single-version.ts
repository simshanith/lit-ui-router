// `pnpm dedupe --check` only fails when re-resolving would shrink the tree,
// so an exact pin beside a newer caret — no version satisfies both — leaves
// two copies of a package the workspace chooses the version of. Fail on any
// such name that resolves to more than one version, less `*-floor` catalog
// pins and the splits below.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { workspaceRoot } from '@tools/bootstrap/root.ts';
import {
  auditSplits,
  controlledNames,
  floorPins,
  formatSplit,
  lockVersions,
  parseLock,
  type SplitAllowance,
} from './single-version.core.ts';

const CHECK = 'check-single-version';

// Splits the workspace asks for. A row that stops splitting fails as stale.
const ALLOWED: SplitAllowance[] = [
  {
    name: 'binary-extensions',
    why: "chokidar 3's is-binary-path pins ^2, under the cem analyzer and vite-plugin-static-copy; the release-diffs worker's npm diff follows libnpmdiff's ^3 list",
  },
  {
    name: 'd3-hierarchy',
    why: '@uirouter/visualizer 7 pins 2.0.0 under the sample apps; ui-router-devtools, its replacement, takes the catalog 3',
  },
  {
    name: 'diff',
    why: '@opentui/core pins 9.0.0 exactly, under the ledger-tui spike; the release tooling takes the catalog 10',
  },
  {
    name: 'effect',
    why: 'the effect-3 alias (catalogs.effect3-compat) runs test:effect3-compat beside the effect 4 line',
  },
  {
    name: 'fast-check',
    why: 'the effect-3 alias pulls fast-check 3; ui-router-server tests take the catalog 5',
  },
  {
    name: 'lit',
    why: 'the lit-2 alias (catalogs.lit2-compat) runs test:lit2-compat beside the lit 3 line',
  },
  {
    name: 'mobx',
    why: 'the mobx-6 alias (catalogs.mobx6-compat) runs test:mobx6-compat beside the mobx 7 line',
  },
  {
    name: 'vite',
    why: 'the vite-7 alias (catalogs.vite7-compat) runs test:vite7-compat beside the vite 8 line',
  },
  {
    name: 'parse5',
    why: 'the catalog takes 8, as eslint-plugin-lit and the eslint-plugin-lit-a11y override do; @lit-labs/ssr and its @parse5/tools stay on the 7 they declare, and eslint-plugin-lit-a11y pulls 4 (dom5) and 6 (parse5-htmlparser2-tree-adapter); dedupe tracked in #1892',
  },
  {
    name: 'typescript',
    why: 'dts-backtest and the typescript6/7 catalogs alias one compiler per line, and dts-backtest keeps a typescript-7.0 leg; attw and the cem analyzer pin their own',
  },
];

const main = (): void => {
  const lock = parseLock(
    readFileSync(join(workspaceRoot, 'pnpm-lock.yaml'), 'utf8'),
  );

  const controlled = controlledNames(lock);

  const { failures, allowed, stale } = auditSplits(
    lockVersions(lock),
    controlled,
    ALLOWED,
    floorPins(lock),
  );

  if (controlled.size === 0) {
    // an empty scope would pass every assertion below; that's a parse bug
    console.error(
      `${CHECK}: pnpm-lock.yaml names no catalog or direct dependency`,
    );
    process.exitCode = 1;

    return;
  }

  for (const failure of failures) {
    console.error(`${CHECK}: ${formatSplit(failure)}`);
  }

  for (const name of stale) {
    console.error(
      `${CHECK}: ${name} is allowlisted but resolves to one version now; drop the row`,
    );
  }

  if (failures.length > 0 || stale.length > 0) {
    console.error(
      `${CHECK}: ${failures.length} split, ${stale.length} stale; override the pin in pnpm-workspace.yaml or allowlist the split with a reason`,
    );
    process.exitCode = 1;

    return;
  }

  console.log(
    `${CHECK}: ${controlled.size} controlled packages resolve to one version each (${allowed.length} allowlisted splits)`,
  );
};

if (import.meta.main) main();
