import { describe, expect, it } from 'vitest';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  TracerProvider,
} from '@opentelemetry/sdk-trace';
import {
  memoryLocationPlugin,
  servicesPlugin,
  UIRouter as CoreRouter,
} from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import { memoryLocationPlugin as runtimeMemoryLocation } from 'ui-router-runtime/location/memory';
import { urlRulesPlugin } from 'ui-router-runtime/url-rules';

import { OtelPlugin } from '../index.ts';

const cores = [
  {
    name: '@uirouter/core',
    create: () => {
      const router = new CoreRouter();
      router.plugin(servicesPlugin);
      router.plugin(memoryLocationPlugin);

      return router;
    },
  },
  {
    name: 'ui-router-runtime',
    create: () => {
      const router = new RuntimeRouter();
      router.plugin(runtimeMemoryLocation);
      router.plugin(urlRulesPlugin);

      return router;
    },
  },
];

describe.each(cores)('OtelPlugin on $name', ({ create }) => {
  it('lets a guard redirect a navigation that changes a null date', async () => {
    const exporter = new InMemorySpanExporter();

    const provider = new TracerProvider({
      spanProcessors: [new SimpleSpanProcessor({ exporter })],
    });

    // SAFETY: the spec uses only members the two routers share.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the two UIRouter classes are nominally distinct
    const router = create() as unknown as CoreRouter;
    router.stateService.defaultErrorHandler(() => {});
    router.stateRegistry.register({ name: 'login' });
    router.stateRegistry.register({
      name: 'report',
      params: { day: { type: 'date', value: null, dynamic: true } },
    });
    await router.stateService.go('report');
    router.transitionService.onBefore({ to: 'report' }, () =>
      router.stateService.target('login'),
    );
    router.plugin(OtelPlugin, { tracer: provider.getTracer('spec') });

    await router.stateService.go('report', { day: new Date(2026, 11, 12) });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await provider.forceFlush();

    expect(router.globals.current.name).toBe('login');
    expect(
      exporter
        .getFinishedSpans()
        .filter((span) => !span.parentSpanContext)
        .map((span) => [
          span.name,
          span.attributes['uirouter.transition.outcome'],
        ]),
    ).toEqual([
      ['report', 'redirected'],
      ['login', 'success'],
    ]);

    router.dispose();
  });
});
