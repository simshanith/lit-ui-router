#!/usr/bin/env node
// ledger-tui [path]: the release ledger in a terminal, opened at a path such as /lit-ui-router.
import { getBuiltinModule } from 'node:process';
import { parseArgs } from 'node:util';

import { OpenTuiHost } from '@effect/ui-opentui';
import { Effect, Layer } from 'effect';

import { App, Navigate } from './app.ts';
import { Ledger } from './ledger.ts';
import { Router } from './router.ts';

const main = async (argv: readonly string[]): Promise<void> => {
  const { positionals } = parseArgs({
    args: [...argv],
    allowPositionals: true,
  });

  if (positionals.length > 1) {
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

  await OpenTuiHost.run(App, {}).pipe(
    Effect.provide(
      Navigate.layer.pipe(
        Layer.provideMerge(Router.layer(positionals[0] ?? '/')),
        Layer.provide(Ledger.fixture),
      ),
    ),
    Effect.runPromise,
  );
};

if (import.meta.main) await main(process.argv.slice(2));
