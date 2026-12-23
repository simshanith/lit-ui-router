/**
 * The run half of a prerender: starts the worker thread over modules a loader
 * already produced and returns what the entry returned. It knows nothing of
 * Vite, so a host that built its own prerender entry can hand it the built
 * files. Unexported for now: `serverRouterPlugin` is its one caller.
 *
 * @internal
 */

import { drainOutput } from '#node-output';

import type { PrerenderResult } from './prerender.ts';
import type { PrerenderJob, RunnerPort } from './prerender-thread.ts';

// Built at runtime so no node: specifier enters the static module graph.
const NODE_STREAM_PROMISES = 'node:stream/promises';

const NODE_URL = 'node:url';

const NODE_WORKER_THREADS = 'node:worker_threads';

const PRERENDER_THREAD = '#prerender-thread';

interface NodeStreamPromises {
  // oxlint-disable-next-line anti-slop/no-unknown-parameters -- node's own finished() takes any stream; the worker's stdio goes in untouched
  finished(stream: unknown): Promise<void>;
}

interface PrerenderWorker {
  stdout: unknown;
  stderr: unknown;
  on(event: 'message', listener: (result: PrerenderResult) => void): void;
  on(event: 'error', listener: (error: Error) => void): void;
  on(event: 'exit', listener: (code: number) => void): void;
  terminate(): Promise<number>;
}

interface NodeWorkerThreads {
  Worker: new (
    filename: string,
    options: { workerData: PrerenderJob; transferList: readonly RunnerPort[] },
  ) => PrerenderWorker;
}

interface NodeUrl {
  fileURLToPath(url: string): string;
}

interface NodeImportMeta {
  resolve(specifier: string): string;
}

/**
 * What a loader hands the run half: the modules to import in order, and how
 * the worker imports them.
 *
 * @internal
 */
export type PrerenderModules = Pick<
  PrerenderJob,
  'modules' | 'runner' | 'sourceMaps'
>;

/**
 * The values the entry is called with, less the writer the worker supplies.
 *
 * @internal
 */
export type PrerenderRunValues = Pick<
  PrerenderJob,
  'entry' | 'outDir' | 'base' | 'shellHtml'
>;

// SAFETY: the run half is node's, whose `import.meta` has `resolve`.
const resolveHere = (specifier: string): string =>
  (import.meta as ImportMeta & NodeImportMeta).resolve(specifier);

// SAFETY: these specifiers name node's modules, whose members take these shapes.
const nodeWorker = async () =>
  (await Promise.all([
    import(NODE_WORKER_THREADS),
    import(NODE_URL),
    import(NODE_STREAM_PROMISES),
  ])) as [NodeWorkerThreads, NodeUrl, NodeStreamPromises];

/**
 * Runs the prerender entry, the last of `loaded.modules`, in a worker thread
 * of its own after the modules before it. One thread per run: globals,
 * registries and loader hooks the entry installs die with it.
 *
 * @throws when a module fails to load, the entry has no default export
 * function, the entry throws, or the worker exits before it answers
 *
 * @internal
 */
export const runPrerenderModules = async (
  loaded: PrerenderModules,
  values: PrerenderRunValues,
): Promise<PrerenderResult> => {
  const [{ Worker }, { fileURLToPath }, { finished }] = await nodeWorker();

  // A path, not a URL: under happy-dom the global URL is not node's.
  const worker = new Worker(fileURLToPath(resolveHere(PRERENDER_THREAD)), {
    workerData: { ...loaded, ...values },
    transferList: loaded.runner ? [loaded.runner.port] : [],
  });

  // A failed build can exit the process before its own pipes take the worker's last output.
  const flushed = async (): Promise<void> => {
    await Promise.allSettled([
      finished(worker.stdout),
      finished(worker.stderr),
    ]);
    await drainOutput();
  };

  return new Promise<PrerenderResult>((resolve, reject) => {
    let failure: Error | undefined;

    worker.on('message', (result) => {
      resolve(result);
      void worker.terminate();
    });
    // The worker's error arrives as a structured clone; `cause` carries it whole.
    worker.on('error', (error) => {
      failure = new Error(
        `serverRouterPlugin: prerender failed: ${error.message}`,
        { cause: error },
      );
    });
    worker.on('exit', (code) => {
      void flushed().then(() => {
        reject(
          failure ??
            new Error(
              `serverRouterPlugin: prerender worker exited with code ${String(code)} before it returned`,
            ),
        );
      });
    });
  });
};
