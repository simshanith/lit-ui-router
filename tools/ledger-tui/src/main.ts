#!/usr/bin/env node
// ledger-tui [path]: the release ledger in a terminal, opened at a path such as /lit-ui-router.
import { getBuiltinModule } from 'node:process';
import { parseArgs } from 'node:util';

import { OpenTuiHost } from '@effect/ui-opentui';
import { workspaceRoot } from '@tools/bootstrap/root.ts';
import { isPublishable, loadWorkspace } from '@tools/pnpm/workspace.ts';
import { Effect, Layer } from 'effect';
import { FetchHttpClient } from 'effect/http';

import { App, Navigate } from './app.ts';
import { Ledger } from './ledger.ts';
import { Router } from './router.ts';

/** The path the command line names, the package list without one, or `undefined` for any flag or a second path. */
export const startPath = (argv: readonly string[]): string | undefined => {
  // Not strict: an unknown flag gets the usage line, not a thrown error.
  const { values, positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
    strict: false,
  });

  return positionals.length > 1 || Object.keys(values).length > 0
    ? undefined
    : (positionals[0] ?? '/');
};

const main = async (argv: readonly string[]): Promise<void> => {
  const path = startPath(argv);

  if (path === undefined) {
    console.error('usage: ledger-tui [path]');
    process.exitCode = 2;

    return;
  }

  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error('ledger-tui: needs a terminal');
    process.exitCode = 2;

    return;
  }

  // OpenTUI draws through a native library, which Node loads with node:ffi.
  if (!getBuiltinModule('node:ffi')) {
    console.error(
      `ledger-tui: needs Node 26.4 or later, not ${process.version}`,
    );
    process.exitCode = 2;

    return;
  }

  const { members } = await loadWorkspace(workspaceRoot);
  const names = members.filter(isPublishable).map(({ name }) => name);

  await OpenTuiHost.run(App, {}).pipe(
    Effect.provide(
      Navigate.layer.pipe(
        Layer.provideMerge(Router.layer(path)),
        Layer.provide(Ledger.layer(names)),
        Layer.provide(FetchHttpClient.layer),
      ),
    ),
    Effect.runPromise,
  );
};

if (import.meta.main) await main(process.argv.slice(2));
