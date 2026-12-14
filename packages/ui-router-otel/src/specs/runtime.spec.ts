import { afterEach, describe, expect, it } from 'vitest';
import { SpanStatusCode } from '@opentelemetry/api';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
  type ReadableSpan,
} from '@opentelemetry/sdk-trace';
import type { UIRouter as CoreUIRouter } from '@uirouter/core';
import { UIRouter } from 'ui-router-runtime';
import { onInvalidPlugin } from 'ui-router-runtime/on-invalid';

import { OtelPlugin } from '../index.ts';

const routers: UIRouter[] = [];

afterEach(() => routers.splice(0).forEach((router) => router.dispose()));

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const setup = () => {
  const exporter = new InMemorySpanExporter();

  const provider = new TracerProvider({
    spanProcessors: [new SimpleSpanProcessor({ exporter })],
  });

  const tracer = provider.getTracer('runtime-spec');
  const router = new UIRouter();
  routers.push(router);
  router.stateService.defaultErrorHandler(() => {});

  // SAFETY: the runtime mirrors core's object model; OtelPlugin reads only that surface.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the runtime's router and core's share no declared type
  const core = router as unknown as CoreUIRouter;

  return {
    router,
    core,
    tracer,
    flush: () => provider.forceFlush(),
    spans: (): ReadableSpan[] => exporter.getFinishedSpans(),
  };
};

describe('OtelPlugin on headless ui-router-runtime', () => {
  it('traces transitions, rejections and invalid targets without viewService or urlService', async () => {
    const { router, core, tracer, flush: flushSpans, spans } = setup();

    for (const name of ['a', 'b', 'held', 'abort', 'redirect', 'boom'])
      router.stateRegistry.register({ name });

    let release = () => {};

    router.transitionService.onStart(
      { to: 'held' },
      () => new Promise<void>((resolve) => (release = resolve)),
    );
    router.transitionService.onBefore({ to: 'abort' }, () => false);
    router.transitionService.onBefore({ to: 'redirect' }, () =>
      router.stateService.target('b'),
    );
    router.transitionService.onStart({ to: 'boom' }, () => {
      throw new RangeError('hook boom');
    });

    const plugin = core.plugin(OtelPlugin, {
      tracer,
      includeIgnored: true,
      timeResolves: true,
      activateResolveSpans: true,
      activateHookSpans: true,
      activateLazyLoadSpans: true,
    });

    await router.stateService.go('a');
    await router.stateService.go('a');
    await router.stateService.go('abort').catch(() => {});
    await router.stateService.go('redirect');
    await flush();

    const pending = router.stateService.go('held').catch(() => {});
    await flush();
    await router.stateService.go('a');
    release();
    await pending;

    await router.stateService.go('boom').catch(() => {});
    await router.stateService.go('missing').catch(() => {});
    await flushSpans();

    const rootSpans = spans().filter((span) => !span.parentSpanContext);

    const outcomes = rootSpans.map((span) => [
      span.name,
      span.attributes['uirouter.transition.outcome'],
    ]);

    expect(outcomes).toEqual([
      ['a', 'success'],
      ['a', 'ignored'],
      ['abort', 'aborted'],
      ['redirect', 'redirected'],
      ['b', 'success'],
      ['a', 'success'],
      ['held', 'superseded'],
      ['boom', 'error'],
      // No invalid-target span: without onInvalidPlugin the runtime's state service has no onInvalid to observe.
    ]);

    const errorSpan = rootSpans.find((span) => span.name === 'boom');
    expect(errorSpan?.status.code).toBe(SpanStatusCode.ERROR);
    expect(errorSpan?.attributes['error.type']).toBe('RangeError');

    plugin.dispose();
  });

  it('traces an invalid target when onInvalidPlugin is installed first', async () => {
    const { router, core, tracer, flush: flushSpans, spans } = setup();
    router.plugin(onInvalidPlugin);
    router.stateRegistry.register({ name: 'a' });

    const plugin = core.plugin(OtelPlugin, { tracer });

    await router.stateService.go('a');
    await router.stateService.go('missing').catch(() => {});
    await flushSpans();

    const invalid = spans().find((span) => span.name === 'invalid target');
    expect(invalid?.attributes).toMatchObject({
      'uirouter.transition.from': 'a',
      'uirouter.transition.to': 'missing',
      'uirouter.transition.outcome': 'invalid',
    });

    plugin.dispose();
  });
});
