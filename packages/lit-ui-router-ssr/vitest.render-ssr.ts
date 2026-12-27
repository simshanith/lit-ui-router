// The browser lane's `renderSsr` command body, in a worker so the DOM shim never lands on the vitest process's globals.
import { parentPort, workerData } from 'node:worker_threads';
import type { AliasOptions } from 'vite';
import { runnerImport } from 'vite';

/** What the command hands the worker. */
export interface RenderSsrData {
  entry: string;
  alias: AliasOptions;
  /** What the client reads as `import.meta.env.PACKAGE_VERSION`, so the signature names its release line. */
  version: string;
  paths: readonly string[];
}

type ServerModule =
  | typeof import('./src/specs/early-subscribers/bare-server.ts')
  | typeof import('./src/specs/early-subscribers/drawn-server.ts')
  | typeof import('./src/specs/hydrate-server.ts')
  | typeof import('./src/specs/register-upgrade-server.ts');

// SAFETY: vitest.config.ts's renderSsr command is the one caller.
const { entry, alias, version, paths } = workerData as RenderSsrData;

const { module } = await runnerImport<ServerModule>(entry, {
  define: { 'import.meta.env.PACKAGE_VERSION': JSON.stringify(version) },
  resolve: { alias },
  logLevel: 'warn',
});

parentPort?.postMessage(await module.renderPaths(paths));
