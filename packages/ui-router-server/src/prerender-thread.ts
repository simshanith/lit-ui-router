/**
 * The prerender worker: one `worker_thread` starts here per run, so whatever
 * the entry and its preloads install (globals, a custom element registry,
 * loader hooks) dies with the thread instead of staying in the host's
 * process. It imports the job's modules in order, calls the last one's
 * default export with the build's values and posts the
 * {@link PrerenderResult} back.
 *
 * How a module loads is the job's: with a {@link PrerenderJob.runner | runner}
 * it goes through Vite's `ModuleRunner`, over a `MessagePort` bridged to a
 * `DevEnvironment` in the parent Vite process; without one, each module is a
 * built file node imports.
 *
 * @internal
 */

import type { FileWriter, PrerenderResult } from './prerender.ts';
import type { PrerenderEntry } from './vite.ts';

/** The error half of the envelope; Vite's `ModuleRunner` assigns it onto the error it throws. */
export interface InvokeError {
  name?: string | undefined;
  message: string;
  stack?: string | undefined;
  cause?: unknown;
}

/** The `{ result }` or `{ error }` envelope Vite's `hot.handleInvoke` returns. */
export type InvokeResult =
  | { result: object | string | number | boolean | null | undefined }
  | { error: InvokeError };

/** The custom event payload Vite's `ModuleRunner` hands `transport.invoke`. */
export interface InvokePayload {
  type: string;
  event: string;
  data: {
    id: string;
    name: string;
    data: readonly unknown[];
  };
}

/** One `vite:invoke` request forwarded from the worker's `ModuleRunner` to the parent's `DevEnvironment`. */
export interface RunnerInvokeRequest {
  id: number;
  payload: InvokePayload;
}

/** The parent's reply to a {@link RunnerInvokeRequest}, handed back to `ModuleRunner`. */
export interface RunnerInvokeResponse {
  id: number;
  response: InvokeResult;
}

/** The worker-side handle on the `MessageChannel` bridged to the parent's `DevEnvironment`. */
export interface RunnerPort {
  on(event: 'message', listener: (message: RunnerInvokeResponse) => void): void;
  postMessage(message: RunnerInvokeRequest): void;
  close(): void;
}

/** How the worker reaches Vite when its modules are not built files. */
export interface PrerenderRunner {
  /** The URL of `vite/module-runner` the plugin itself resolved. */
  moduleRunner: string;
  /** The transferred `MessagePort` wired to the parent's `DevEnvironment`. */
  port: RunnerPort;
}

/** What the host hands the worker as `workerData`. */
export interface PrerenderJob {
  /** The modules to import, in order: the preloads, then the entry. Built files as `file:` URLs, or ids for the {@link PrerenderJob.runner | runner}. */
  modules: readonly string[];
  /** Loads the modules through Vite's `ModuleRunner`; without it node imports them. */
  runner?: PrerenderRunner | undefined;
  /** Maps stack traces of built modules back to their sources. */
  sourceMaps?: boolean | undefined;
  /** The entry as the user named it, for error messages. */
  entry: string;
  /** Vite's resolved output directory, absolute. */
  outDir: string;
  /** Vite's resolved `base`. */
  base: string;
  /** The built `index.html`. */
  shellHtml: string;
}

// Built at runtime so no node: specifier enters the static module graph.
const NODE_WORKER_THREADS = 'node:worker_threads';

const NODE_FS = 'node:fs/promises';

const NODE_PATH = 'node:path';

const NODE_PROCESS = 'node:process';

// Typed structurally so src never pulls in @types/node or vite.
interface NodeWorkerThreads {
  parentPort: { postMessage(value: PrerenderResult): void } | null;
  workerData: PrerenderJob;
}

interface NodeFsPromises {
  mkdir(
    path: string,
    options: { recursive: boolean },
  ): Promise<string | undefined>;
  writeFile(path: string, data: string, encoding: string): Promise<void>;
}

interface OutputStream {
  write(chunk: string, callback: () => void): boolean;
}

interface NodeProcess {
  stdout: OutputStream;
  stderr: OutputStream;
  setSourceMapsEnabled(enabled: boolean): void;
}

interface NodePath {
  dirname(path: string): string;
}

interface PrerenderModule {
  default?: PrerenderEntry;
}

interface ModuleImporter {
  import(id: string): Promise<PrerenderModule>;
  close(): Promise<void>;
}

interface ModuleRunnerTransport {
  invoke(payload: InvokePayload): Promise<InvokeResult>;
  disconnect(): void;
}

type ModuleRunnerInstance = ModuleImporter;

interface ViteModuleRunnerApi {
  ModuleRunner: new (options: {
    transport: ModuleRunnerTransport;
    hmr: false;
    createImportMeta: (modulePath: string) => object | Promise<object>;
  }) => ModuleRunnerInstance;
  createNodeImportMeta(modulePath: string): object | Promise<object>;
}

// Forwards `ModuleRunner` invoke RPCs to the parent's `DevEnvironment` over the transferred port.
const createPortTransport = (port: RunnerPort): ModuleRunnerTransport => {
  let nextId = 0;
  const pending = new Map<number, (response: InvokeResult) => void>();

  port.on('message', ({ id, response }) => {
    const resolve = pending.get(id);

    if (!resolve) return;

    pending.delete(id);
    resolve(response);
  });

  return {
    invoke(payload) {
      const id = ++nextId;

      return new Promise((resolve) => {
        pending.set(id, resolve);
        port.postMessage({ id, payload });
      });
    },
    disconnect() {
      port.close();
    },
  };
};

// Every dependency loads from node, as under `node entry.ts`; only app modules and plugins go through Vite.
const runnerImporter = async ({
  moduleRunner,
  port,
}: PrerenderRunner): Promise<ModuleImporter> => {
  // SAFETY: `moduleRunner` is the plugin's `vite/module-runner`, which takes this shape on the peer range.
  const { ModuleRunner, createNodeImportMeta } = (await import(
    moduleRunner
  )) as ViteModuleRunnerApi;

  return new ModuleRunner({
    transport: createPortTransport(port),
    hmr: false,
    createImportMeta: createNodeImportMeta,
  });
};

// Built files: node imports each one, and nothing is left to close.
const nodeImporter: ModuleImporter = {
  // SAFETY: a built prerender module has this shape, and `runJob` checks its default export.
  import: async (url) => (await import(url)) as PrerenderModule,
  close: async () => {},
};

const runJob = async (job: PrerenderJob): Promise<PrerenderResult> => {
  // SAFETY: these specifiers name node's own modules, which take these shapes.
  const [fs, path] = (await Promise.all([
    import(NODE_FS),
    import(NODE_PATH),
  ])) as [NodeFsPromises, NodePath];

  const importer = job.runner ? await runnerImporter(job.runner) : nodeImporter;

  const write: FileWriter = async (file, body) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, body, 'utf8');
  };

  try {
    let last: PrerenderModule = {};

    for (const id of job.modules) last = await importer.import(id);

    const { default: entry } = last;

    if (!(entry instanceof Function))
      throw new Error(
        `prerender entry '${job.entry}' has no default export function`,
      );

    return await entry({
      outDir: job.outDir,
      base: job.base,
      shellHtml: job.shellHtml,
      write,
    });
  } finally {
    await importer.close();
  }
};

// SAFETY: `NODE_WORKER_THREADS` and `NODE_PROCESS` name node's modules, whose members take these shapes; the plugin passes a PrerenderJob as workerData.
const [{ parentPort, workerData }, nodeProcess] = (await Promise.all([
  import(NODE_WORKER_THREADS),
  import(NODE_PROCESS),
])) as [NodeWorkerThreads, NodeProcess];

const { stdout, stderr } = nodeProcess;

// Before the first module loads: node reads a module's source map as it compiles it.
if (workerData.sourceMaps) nodeProcess.setSourceMapsEnabled(true);

const drained = (stream: OutputStream): Promise<void> =>
  new Promise((resolve) => stream.write('', () => resolve()));

const flush = (): Promise<[void, void]> =>
  Promise.all([drained(stdout), drained(stderr)]);

const run = runJob(workerData);

// The plugin terminates the thread on the result, so the parent must take every write first, on either outcome.
await run.then(flush, flush);

parentPort?.postMessage(await run);
