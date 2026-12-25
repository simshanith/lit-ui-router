/**
 * THE PREFERENCES — two live switches over the router, both off by default:
 * the ui-router-devtools panel, over the page, with the router's spans on its
 * Timeline, and @uirouter/core's trace in the console. Each reads a url override first
 * (`?feature-enable-<name>=true|1|false|0`, the sample apps' form, held for
 * the page's life and shown as forced), then localStorage, then the default.
 * The stored value is a convenience, never a requirement.
 */
import type { UIRouter } from 'ui-router-runtime';
import type { Trace } from 'ui-router-runtime/trace';
import { ARTIFACT } from './mode.ts';
import { setSpanSink, startSpans, stopSpans } from './telemetry.ts';

export type PrefName = 'devtools' | 'trace';

export interface PrefState {
  on: boolean;
  /** Set from the url, so the switch is shown but not thrown. */
  forced: boolean;
}

const KEYS: Record<PrefName, string> = { devtools: 'atlas-devtools', trace: 'atlas-trace' };
const TRACE_CATEGORIES = ['TRANSITION', 'RESOLVE', 'VIEWCONFIG', 'UIVIEW'] as const;
// Read at load: the router's first sync rewrites the url without the feature params.
// Optional: @lit-labs/ssr's dom shim has no location (prerender.ts).
const SEARCH = new URLSearchParams(globalThis.location?.search ?? '');

function urlOverride(name: PrefName): boolean | undefined {
  const value = SEARCH.get(`feature-enable-${name}`);
  if (value === null) return undefined;
  return value === 'true' || value === '1';
}

export function readPref(name: PrefName): PrefState {
  const forced = urlOverride(name);
  if (forced !== undefined) return { on: forced, forced: true };
  try {
    return { on: localStorage.getItem(KEYS[name]) === 'on', forced: false };
  } catch {
    return { on: false, forced: false };
  }
}

function writePref(name: PrefName, on: boolean): void {
  try {
    localStorage.setItem(KEYS[name], on ? 'on' : 'off');
  } catch {
    // private windows and blocked site data both throw here
  }
}

let router: UIRouter | undefined;
let tracer: Trace | undefined;
let devtools: { dispose(): void } | undefined;
let wanted = false;

// The tracer and its message text are a chunk the page fetches the first time the switch is on.
async function applyTrace(on: boolean): Promise<void> {
  if (!on) {
    tracer?.disable(...TRACE_CATEGORIES);
    return;
  }
  if (!tracer && router) {
    try {
      const { tracePlugin } = await import('ui-router-runtime/trace');
      tracer ??= router.plugin(tracePlugin).trace;
    } catch (error) {
      console.warn('atlas: the trace is off', error);
    }
  }
  tracer?.enable(...TRACE_CATEGORIES);
}

async function applyDevtools(on: boolean): Promise<void> {
  wanted = on;
  if (!on) {
    devtools?.dispose();
    devtools = undefined;
    setSpanSink(undefined);
    await stopSpans();
    return;
  }
  if (devtools || !router) return;
  // A chunk that fails to load costs the panel and never the page.
  try {
    const [{ DevtoolsPlugin }, { litViewLocator }] = await Promise.all([
      import('ui-router-devtools/plugin'),
      import('ui-router-devtools/lit-ui-router'),
    ]);
    // the switch may have been thrown back while the chunk loaded
    if (!wanted || devtools) return;
    const plugin = router.plugin(DevtoolsPlugin, { viewLocator: litViewLocator });
    devtools = plugin;
    setSpanSink(plugin.element);
    await startSpans(router);
  } catch (error) {
    console.warn('atlas: the devtools are off', error);
  }
}

export function setTrace(on: boolean): Promise<void> {
  writePref('trace', on);
  return applyTrace(on);
}

export function setDevtools(on: boolean): Promise<void> {
  writePref('devtools', on);
  return applyDevtools(on);
}

/** Applies the stored trace preference; before the boot, whose hydration the trace logs. */
export function installTrace(target: UIRouter): Promise<void> {
  router = target;
  return applyTrace(readPref('trace').on);
}

/** Seats the router and applies the stored devtools preference; before the boot, so the panel records the first transition. */
export async function installPrefs(target: UIRouter): Promise<void> {
  router = target;
  // the artifact is one offline file and carries neither the panel nor the spans
  if (!ARTIFACT) await applyDevtools(readPref('devtools').on);
}
