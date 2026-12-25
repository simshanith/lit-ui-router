// A router with no `trace`, as `ui-router-runtime`'s is without `tracePlugin`: the tracing steps aside.
import { trace } from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import { tracePlugin } from 'ui-router-runtime/trace';
import { afterEach, describe, expect, it, vi } from 'vitest';

import '../register.js';
import {
  registerTraceCategory,
  traceCategoryEnabled,
  tracerFor,
} from '../trace-categories.js';
import { UiViewRenderer } from '../ui-view-renderer.js';
import { makeRouter, rootTemplate } from './fixture.js';
import { bootAt, draw, serve } from './round-trip.js';

afterEach(() => {
  trace.disable();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('a router with no trace', () => {
  it('has no tracer and registers nothing', () => {
    const router = new RuntimeRouter();

    // SAFETY: registerTraceCategory reads `trace` alone.
    registerTraceCategory(router as never, 'HYDRATION');

    expect(router.trace).toBeUndefined();
    expect(tracerFor({}, 'TRANSITION', 'HYDRATION')).toBeUndefined();
    expect(tracerFor(undefined, 'TRANSITION', 'HYDRATION')).toBeUndefined();
    expect(traceCategoryEnabled('HYDRATION', undefined)).toBe(false);
  });

  it('boots a served document without a hydration line', async () => {
    const markup = await draw(rootTemplate, [UiViewRenderer], '/shell/detail');

    const { container } = serve(markup);
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const router = makeRouter();
    Reflect.deleteProperty(router, 'trace');
    trace.enable();

    const { outcome } = await bootAt(
      container,
      rootTemplate,
      '/shell/detail',
      {},
      router,
    );

    expect(outcome).toBe('adopted');
    expect(
      log.mock.calls.filter(([line]) =>
        /^bootstrap: |^ui-view: Adopted /.test(String(line)),
      ),
    ).toEqual([]);
  });
});

describe('a runtime router with tracePlugin', () => {
  it('registers through its own registerCategory', () => {
    const router = new RuntimeRouter();
    const { trace: tracer } = router.plugin(tracePlugin);

    // SAFETY: registerTraceCategory reads `trace` alone.
    registerTraceCategory(router as never, 'HYDRATION');

    expect(router.trace).toBe(tracer);
    expect(tracer.enabled('HYDRATION')).toBe(false);

    tracer.enable();

    expect(tracer.enabled('HYDRATION')).toBe(true);
  });
});
