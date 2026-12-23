import { afterEach, describe, expect, it } from 'vitest';
import { context, trace, type Tracer } from '@opentelemetry/api';
import {
  InMemorySpanExporter,
  SimpleSpanProcessor,
  StackContextManager,
  TracerProvider,
  type ReadableSpan,
} from '@opentelemetry/sdk-trace';
import {
  memoryLocationPlugin,
  servicesPlugin,
  UIRouter as CoreRouter,
  type LazyLoadResult,
  type StateDeclaration,
  type StateObject,
} from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import { lazyLoadPlugin } from 'ui-router-runtime/lazy-load';
import { viewsPlugin } from 'ui-router-runtime/views';

import { OtelPlugin, type OtelPluginOptions } from '../index.ts';

type Load = () => Promise<LazyLoadResult>;

/** The parts of a router the scenarios drive, typed alike for both cores. */
interface Subject {
  register(state: StateDeclaration): void;
  go(name: string): Promise<void>;
  /** Holds the transitions to a state at their start until the promise settles. */
  hold(name: string, until: Promise<void>): void;
  /** Decorates every state's `lazyLoad`. */
  decorate(builder: (state: StateObject) => Load | undefined): void;
  built(name: string): StateObject;
  otel(options: OtelPluginOptions): { dispose(): void };
  dispose(): void;
}

const subjectOf = (router: CoreRouter): Subject => {
  const { stateRegistry, stateService, transitionService } = router;

  stateService.defaultErrorHandler(() => {});

  return {
    register: (state) => void stateRegistry.register(state),
    go: (name) =>
      stateService.go(name).then(
        () => {},
        () => {},
      ),
    hold: (name, until) =>
      void transitionService.onStart({ to: name }, () => until),
    decorate: (builder) =>
      void stateRegistry.decorator('lazyLoad', (state) => builder(state)),
    // SAFETY: the scenarios ask only for states they registered.
    built: (name) => stateRegistry.get(name).$$state!(),
    otel: (options) => router.plugin(OtelPlugin, options),
    dispose: () => router.dispose(),
  };
};

const CORES = {
  '@uirouter/core': () => {
    const router = new CoreRouter();
    router.plugin(servicesPlugin);
    router.plugin(memoryLocationPlugin);

    return subjectOf(router);
  },
  'ui-router-runtime': () => {
    const router = new RuntimeRouter();
    router.plugin(viewsPlugin);
    router.plugin(lazyLoadPlugin);

    // SAFETY: with these plugins the runtime has every core member subjectOf reads.
    // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the two UIRouter classes are nominally distinct
    return subjectOf(router as unknown as CoreRouter);
  },
};

const CORE_NAMES = ['@uirouter/core', 'ui-router-runtime'] as const;

type Core = (typeof CORE_NAMES)[number];

const subjects: Subject[] = [];

afterEach(() => {
  subjects.splice(0).forEach((subject) => subject.dispose());
  context.disable();
});

const start = (core: Core) => {
  context.disable();
  context.setGlobalContextManager(new StackContextManager().enable());

  const exporter = new InMemorySpanExporter();

  const provider = new TracerProvider({
    spanProcessors: [new SimpleSpanProcessor({ exporter })],
  });

  const tracer = provider.getTracer('spec');
  const subject = CORES[core]();
  subjects.push(subject);

  return {
    subject,
    tracer,
    spans: async () => {
      // A redirect's result waits a task for its successor.
      await new Promise((resolve) => setTimeout(resolve, 0));
      await provider.forceFlush();

      return exporter.getFinishedSpans();
    },
  };
};

// Ids are random and times vary, so a span is described by names.
const describeSpans = (spans: ReadableSpan[]) => {
  const nameOf = (id: string | undefined) =>
    spans.find((span) => span.spanContext().spanId === id)?.name;

  return spans.map((span) => ({
    name: span.name,
    kind: span.kind,
    parent: nameOf(span.parentSpanContext?.spanId),
    attributes: span.attributes,
    status: span.status,
    links: span.links.map((link) => nameOf(link.context.spanId)),
    events: span.events.map(({ name, attributes }) => ({ name, attributes })),
  }));
};

type Scenario = (subject: Subject, tracer: Tracer) => Promise<void>;

const run = async (core: Core, scenario: Scenario) => {
  const { subject, tracer, spans } = start(core);

  await scenario(subject, tracer);

  return describeSpans(await spans());
};

const isLoad = ({ name }: { name: string }) => name.startsWith('lazy load');

const otelOn = (subject: Subject, tracer: Tracer) =>
  subject.otel({ tracer, activateLazyLoadSpans: true });

const loaded: Load = () => Promise.resolve({ states: [{ name: 'users' }] });

const ok = (state: string, parent = state) => ({
  name: `lazy load ${state}`,
  parent,
  attributes: { 'uirouter.state': state },
  status: { code: 0 },
});

const failed = (state: string) => ({
  name: `lazy load ${state}`,
  parent: state,
  attributes: { 'uirouter.state': state, 'error.type': 'TypeError' },
  status: { code: 2, message: 'offline' },
  events: [
    { name: 'exception', attributes: { 'exception.message': 'offline' } },
  ],
});

const SCENARIOS = {
  'a future state that loads': {
    scenario: async (subject, tracer) => {
      subject.register({
        name: 'users.**',
        lazyLoad: () => {
          tracer.startSpan('GET users').end();

          return loaded();
        },
      });
      otelOn(subject, tracer);
      await subject.go('users');
    },
    loads: [ok('users.**')],
    outcomes: ['redirected', 'success'],
  },
  'a state that loads its own code': {
    scenario: async (subject, tracer) => {
      subject.register({
        name: 'page',
        lazyLoad: () => Promise.resolve({ states: [] }),
      });
      subject.register({ name: 'home' });
      otelOn(subject, tracer);
      await subject.go('page');
      await subject.go('home');
      // Loaded, so no second span.
      await subject.go('page');
    },
    loads: [ok('page')],
    outcomes: ['redirected', 'success', 'success', 'success'],
  },
  'a rejected load, then its retry': {
    scenario: async (subject, tracer) => {
      let calls = 0;

      subject.register({
        name: 'users.**',
        lazyLoad: () =>
          ++calls === 1 ? Promise.reject(new TypeError('offline')) : loaded(),
      });
      otelOn(subject, tracer);
      await subject.go('users');
      await subject.go('users');
    },
    loads: [failed('users.**'), ok('users.**')],
    outcomes: ['error', 'redirected', 'success'],
  },
  'a load whose function throws': {
    scenario: async (subject, tracer) => {
      subject.register({
        name: 'users.**',
        lazyLoad: () => {
          throw new TypeError('offline');
        },
      });
      otelOn(subject, tracer);
      await subject.go('users');
    },
    loads: [failed('users.**')],
    outcomes: ['error'],
  },
  'a load that outlives a later transition': {
    scenario: async (subject, tracer) => {
      let release = () => {};

      const held = new Promise<void>((resolve) => (release = resolve));

      subject.register({ name: 'home' });
      subject.register({ name: 'users.**', lazyLoad: () => held.then(loaded) });
      otelOn(subject, tracer);

      const first = subject.go('users');

      await subject.go('home');
      release();
      await first;
    },
    loads: [ok('users.**')],
    // Neither core supersedes a transition in its before phase, so the load's retry still lands.
    outcomes: ['success', 'redirected', 'success'],
  },
  'a load whose retry supersedes a later transition': {
    scenario: async (subject, tracer) => {
      let release = () => {};

      let finish = () => {};

      const held = new Promise<void>((resolve) => (release = resolve));

      subject.register({ name: 'home' });
      subject.hold('home', new Promise((resolve) => (finish = resolve)));
      subject.register({ name: 'users.**', lazyLoad: () => held.then(loaded) });
      otelOn(subject, tracer);

      const first = subject.go('users');
      const second = subject.go('home');

      release();
      await first;
      finish();
      await second;
    },
    loads: [ok('users.**')],
    outcomes: ['redirected', 'success', 'superseded'],
  },
  'a load whose retry is superseded': {
    scenario: async (subject, tracer) => {
      let finish = () => {};

      let started = () => {};

      const retried = new Promise<void>((resolve) => (started = resolve));
      const held = new Promise<void>((resolve) => (finish = resolve));

      subject.register({ name: 'home' });
      subject.register({
        name: 'users.**',
        lazyLoad: () => {
          // The retry targets the loaded state, which the hold then stops.
          subject.hold('users', held);
          setTimeout(started, 0);

          return loaded();
        },
      });
      otelOn(subject, tracer);

      const first = subject.go('users');

      await retried;
      await subject.go('home');
      finish();
      await first;
    },
    loads: [ok('users.**')],
    outcomes: ['redirected', 'success', 'superseded'],
  },
  'a second transition that awaits a running load': {
    scenario: async (subject, tracer) => {
      let release = () => {};

      const held = new Promise<void>((resolve) => (release = resolve));

      subject.register({
        name: 'users.**',
        lazyLoad: () => held.then(loaded),
      });
      otelOn(subject, tracer);

      const both = [subject.go('users'), subject.go('users')];
      release();
      await Promise.all(both);
    },
    loads: [ok('users.**')],
    outcomes: ['redirected', 'redirected', 'success'],
  },
  'a lazyLoad that a decorator adds': {
    scenario: async (subject, tracer) => {
      subject.decorate(({ name }) =>
        name === 'page' ? () => Promise.resolve({ states: [] }) : undefined,
      );
      subject.register({ name: 'page' });
      otelOn(subject, tracer);
      await subject.go('page');
    },
    loads: [ok('page')],
    outcomes: ['redirected', 'success'],
  },
  'a lazyLoad that a decorator removes': {
    scenario: async (subject, tracer) => {
      subject.decorate(() => undefined);
      subject.register({
        name: 'page',
        lazyLoad: () => Promise.resolve({ states: [] }),
      });
      otelOn(subject, tracer);
      await subject.go('page');
    },
    loads: [],
    outcomes: ['success'],
  },
} satisfies Record<
  string,
  { scenario: Scenario; loads: object[]; outcomes: string[] }
>;

describe('activateLazyLoadSpans on both cores', () => {
  it.each(Object.entries(SCENARIOS))(
    'reports the same spans for %s',
    async (_name, { scenario, loads, outcomes }) => {
      const core = await run('@uirouter/core', scenario);
      const runtime = await run('ui-router-runtime', scenario);

      expect(core.filter(isLoad)).toMatchObject(loads);
      expect(core.filter(isLoad)).toHaveLength(loads.length);
      expect(
        core.flatMap(
          ({ attributes }) => attributes['uirouter.transition.outcome'] ?? [],
        ),
      ).toEqual(outcomes);
      expect(runtime).toEqual(core);
    },
  );

  it.each(CORE_NAMES)(
    'runs the load with its span active on %s',
    async (core) => {
      let active: string | undefined;

      const { subject, tracer, spans } = start(core);

      subject.register({
        name: 'users.**',
        lazyLoad: () => {
          active = trace.getActiveSpan()?.spanContext().spanId;

          return loaded();
        },
      });
      otelOn(subject, tracer);
      await subject.go('users');

      expect(active).toBeDefined();
      expect((await spans()).find(isLoad)?.spanContext().spanId).toBe(active);
    },
  );

  it.each(CORE_NAMES)(
    'leaves a state as it was on dispose on %s',
    async (core) => {
      const { subject, tracer } = start(core);
      const fails: Load = () => Promise.reject(new Error('no'));

      subject.register({ name: 'declared', lazyLoad: fails });
      subject.decorate(() => () => fails());
      subject.register({ name: 'decorated' });

      const names = ['declared', 'decorated'];

      const read = () =>
        names.map((name) => {
          const built = subject.built(name);

          return [Object.hasOwn(built, 'lazyLoad'), built.lazyLoad];
        });

      const before = read();
      const plugin = otelOn(subject, tracer);

      for (const name of names) await subject.go(name);

      expect(read()).not.toEqual(before);
      plugin.dispose();
      expect(read()).toEqual(before);
    },
  );
});
