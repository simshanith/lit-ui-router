import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  ALL_EVENTS,
  drain,
  recordPipeline,
  stockPipeline,
  ticks,
} from '@tools/router-oracle/pipeline';
import type {
  PipelineEvent,
  PipelineHooks,
  PipelineKit,
  PipelineRouter,
  PipelineState,
  PipelineTrace,
  PipelineTransition,
} from '@tools/router-oracle/pipeline';
import { gate, pipelineOf } from '@tools/router-oracle/engines';
import { ENGINES } from './engines.ts';

// The async transition pipeline's half of the #2636 oracle (R2b): hook order
// by phase and priority, how abort, redirect, supersede and error settle,
// and what each accessor reads, recorded from @uirouter/core. Transitions run
// through transitionService.create() or stateService.transitionTo(), with no
// views, resolves or url sync.

interface Recorded {
  events: string[];
  globals: object;
}

interface PipelineCase {
  label: string;
  states?: PipelineState[];
  /** The events the recorder logs; default all eight. */
  events?: readonly PipelineEvent[];
  run(kit: PipelineKit, trace: PipelineTrace): Promise<void> | void;
  expected: Recorded;
}

const STATES: PipelineState[] = [
  { name: 'a', url: '/a' },
  { name: 'a.b', url: '/b' },
  { name: 'a.c', url: '/c' },
  { name: 'd', url: '/d/:id' },
  { name: 'e', url: '/e?q', params: { q: { value: '1', dynamic: true } } },
  { name: 'p', url: '/p/:pid' },
  { name: 'p.q', url: '/q/:qid?{flag:bool}' },
  { name: 'abs', abstract: true },
  { name: 'abs.child', url: '/child' },
];

const names = (states: readonly { name?: string }[]) =>
  states.map(({ name }) => name || '(root)');

// oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- core types `custom` any
const custom = (trans: PipelineTransition): Record<string, unknown> =>
  // SAFETY: the suites pass `custom` as a plain object.
  // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- as above
  (trans.options().custom ?? {}) as Record<string, unknown>;

// Core's stringify spells out undefined params as "undefined"; runtime's compact JSON.stringify omits them (#2636).
const stripUndefinedParams = (text: string) =>
  text
    .replaceAll(/,"[^"]+":"undefined"/g, '')
    .replaceAll(/\{"[^"]+":"undefined",/g, '{')
    .replaceAll(/\{"[^"]+":"undefined"\}/g, '{}');

/** What every accessor reads, by name and `$id`. */
const snapshot = (trans: PipelineTransition, trace: PipelineTrace) => {
  const tree = trans.treeChanges();
  const options = trans.options();
  const target = trans.targetState();

  return {
    string: stripUndefinedParams(trans.toString()),
    to: trans.to().name,
    from: trans.from().name,
    params: { ...trans.params() },
    fromParams: { ...trans.params('from') },
    paramsChanged: { ...trans.paramsChanged() },
    entering: names(trans.entering()),
    exiting: names(trans.exiting()),
    retained: names(trans.retained()),
    options: {
      custom: options.custom,
      source: options.source,
      reload: String(options.reload),
      inherit: options.inherit,
      location: options.location,
      supercede: options.supercede,
    },
    redirectedFrom: trans.redirectedFrom()?.$id ?? null,
    original: trans.originalTransition().$id,
    error: trans.error() === undefined ? 'none' : trace.describe(trans.error()),
    isActive: trans.isActive(),
    valid: trans.valid(),
    ignored: trans.ignored(),
    dynamic: trans.dynamic(),
    isA: trans.is({ to: 'a.**' }),
    target: { name: target.name(), params: { ...target.params() } },
    treeChanges: Object.fromEntries(
      Object.entries(tree)
        .filter(([path]) => path !== 'retainedWithToParams')
        .map(([path, nodes]) => [
          path,
          nodes.map(({ state, paramValues }) => [
            state.name,
            { ...paramValues },
          ]),
        ]),
    ),
  };
};

// Recorded from core for the generated cases, by label.
// oxlint-disable-next-line anti-slop/no-known-value-widening -- looked up by generated labels
const FAMILIES: Record<string, Recorded> = {
  'false from onBefore aborts the transition': {
    events: [
      '#0 onBefore (root)->a.b',
      '#0 onStart (root)->a.b',
      '#0 onRetain (root)',
      '#0 onEnter a',
      '#0 onEnter a.b',
      '#0 onFinish (root)->a.b',
      '#0 onSuccess (root)->a.b',
      '#1 onBefore a.b->a.c',
      '#1 onError a.b->a.c ABORTED "Hook aborted transition"',
      'to a.c rejected ABORTED "Hook aborted transition"',
    ],
    globals: {
      current: 'a.b',
      $current: 'a.b',
      params: '{"#":null}',
      transition: 'null',
      lastStartedTransitionId: 0,
      successful: '#0',
      history: '#0',
    },
  },
  'false from onStart aborts the transition': {
    events: [
      '#0 onBefore (root)->a.b',
      '#0 onStart (root)->a.b',
      '#0 onRetain (root)',
      '#0 onEnter a',
      '#0 onEnter a.b',
      '#0 onFinish (root)->a.b',
      '#0 onSuccess (root)->a.b',
      '#1 onBefore a.b->a.c',
      '#1 onStart a.b->a.c',
      '#1 onError a.b->a.c ABORTED "Hook aborted transition"',
      'to a.c rejected ABORTED "Hook aborted transition"',
    ],
    globals: {
      current: 'a.b',
      $current: 'a.b',
      params: '{"#":null}',
      transition: 'null',
      lastStartedTransitionId: 1,
      successful: '#0',
      history: '#1',
    },
  },
  'false from onExit aborts the transition': {
    events: [
      '#0 onBefore (root)->a.b',
      '#0 onStart (root)->a.b',
      '#0 onRetain (root)',
      '#0 onEnter a',
      '#0 onEnter a.b',
      '#0 onFinish (root)->a.b',
      '#0 onSuccess (root)->a.b',
      '#1 onBefore a.b->a.c',
      '#1 onStart a.b->a.c',
      '#1 onExit a.b',
      '#1 onError a.b->a.c ABORTED "Hook aborted transition"',
      'to a.c rejected ABORTED "Hook aborted transition"',
    ],
    globals: {
      current: 'a.b',
      $current: 'a.b',
      params: '{"#":null}',
      transition: 'null',
      lastStartedTransitionId: 1,
      successful: '#0',
      history: '#1',
    },
  },
  'false from onRetain aborts the transition': {
    events: [
      '#0 onBefore (root)->a.b',
      '#0 onStart (root)->a.b',
      '#0 onRetain (root)',
      '#0 onEnter a',
      '#0 onEnter a.b',
      '#0 onFinish (root)->a.b',
      '#0 onSuccess (root)->a.b',
      '#1 onBefore a.b->a.c',
      '#1 onStart a.b->a.c',
      '#1 onExit a.b',
      '#1 onRetain (root)',
      '#1 onError a.b->a.c ABORTED "Hook aborted transition"',
      'to a.c rejected ABORTED "Hook aborted transition"',
    ],
    globals: {
      current: 'a.b',
      $current: 'a.b',
      params: '{"#":null}',
      transition: 'null',
      lastStartedTransitionId: 1,
      successful: '#0',
      history: '#1',
    },
  },
  'false from onEnter aborts the transition': {
    events: [
      '#0 onBefore (root)->a.b',
      '#0 onStart (root)->a.b',
      '#0 onRetain (root)',
      '#0 onEnter a',
      '#0 onEnter a.b',
      '#0 onFinish (root)->a.b',
      '#0 onSuccess (root)->a.b',
      '#1 onBefore a.b->a.c',
      '#1 onStart a.b->a.c',
      '#1 onExit a.b',
      '#1 onRetain (root)',
      '#1 onRetain a',
      '#1 onEnter a.c',
      '#1 onError a.b->a.c ABORTED "Hook aborted transition"',
      'to a.c rejected ABORTED "Hook aborted transition"',
    ],
    globals: {
      current: 'a.b',
      $current: 'a.b',
      params: '{"#":null}',
      transition: 'null',
      lastStartedTransitionId: 1,
      successful: '#0',
      history: '#1',
    },
  },
  'false from onFinish aborts the transition': {
    events: [
      '#0 onBefore (root)->a.b',
      '#0 onStart (root)->a.b',
      '#0 onRetain (root)',
      '#0 onEnter a',
      '#0 onEnter a.b',
      '#0 onFinish (root)->a.b',
      '#0 onSuccess (root)->a.b',
      '#1 onBefore a.b->a.c',
      '#1 onStart a.b->a.c',
      '#1 onExit a.b',
      '#1 onRetain (root)',
      '#1 onRetain a',
      '#1 onEnter a.c',
      '#1 onFinish a.b->a.c',
      '#1 onError a.b->a.c ABORTED "Hook aborted transition"',
      'to a.c rejected ABORTED "Hook aborted transition"',
    ],
    globals: {
      current: 'a.b',
      $current: 'a.b',
      params: '{"#":null}',
      transition: 'null',
      lastStartedTransitionId: 1,
      successful: '#0',
      history: '#1',
    },
  },
  'an async onBefore at 0 ticks, a second transition 0 ticks later': {
    events: [
      '#0 onBefore (root)->a.b',
      '#1 onBefore (root)->a.b',
      '#2 onBefore (root)->a.c',
      '#2 onStart (root)->a.c',
      '#2 onSuccess (root)->a.c',
      '#0 onError (root)->a.b SUPERSEDED by #2',
      'to a.c resolved a.c',
      'defaultErrorHandler SUPERSEDED by #2',
      '#1 onError (root)->a.b SUPERSEDED by #2',
      'defaultErrorHandler SUPERSEDED by #2',
      'to a.b rejected SUPERSEDED by #2',
      'to a.b again rejected SUPERSEDED by #2',
    ],
    globals: {
      current: 'a.c',
      $current: 'a.c',
      params: '{"#":null}',
      transition: 'null',
      lastStartedTransitionId: 2,
      successful: '#2',
      history: '#2',
    },
  },
  'an async onBefore at 0 ticks, a second transition 1 ticks later': {
    events: [
      '#0 onBefore (root)->a.b',
      '#1 onBefore (root)->a.b',
      '#2 onBefore (root)->a.c',
      '#0 onStart (root)->a.b',
      '#0 onSuccess (root)->a.b',
      '#2 onStart (root)->a.c',
      'to a.b resolved a.b',
      '#2 onSuccess (root)->a.c',
      '#1 onError (root)->a.b IGNORED',
      'to a.c resolved a.c',
      'to a.b again resolved a.c',
    ],
    globals: {
      current: 'a.c',
      $current: 'a.c',
      params: '{"#":null}',
      transition: 'null',
      lastStartedTransitionId: 2,
      successful: '#2',
      history: '#2',
    },
  },
  'an async onBefore at 0 ticks, a second transition 2 ticks later': {
    events: [
      '#0 onBefore (root)->a.b',
      '#1 onBefore (root)->a.b',
      '#2 onBefore (root)->a.c',
      '#0 onStart (root)->a.b',
      '#0 onSuccess (root)->a.b',
      'to a.b resolved a.b',
      '#2 onStart (root)->a.c',
      '#1 onError (root)->a.b IGNORED',
      '#2 onSuccess (root)->a.c',
      'to a.c resolved a.c',
      'to a.b again resolved a.c',
    ],
    globals: {
      current: 'a.c',
      $current: 'a.c',
      params: '{"#":null}',
      transition: 'null',
      lastStartedTransitionId: 2,
      successful: '#2',
      history: '#2',
    },
  },
  'an async onBefore at 0 ticks, a second transition 3 ticks later': {
    events: [
      '#0 onBefore (root)->a.b',
      '#1 onBefore (root)->a.b',
      '#0 onStart (root)->a.b',
      '#2 onBefore (root)->a.c',
      '#0 onSuccess (root)->a.b',
      'to a.b resolved a.b',
      '#2 onStart (root)->a.c',
      '#1 onError (root)->a.b IGNORED',
      '#2 onSuccess (root)->a.c',
      'to a.c resolved a.c',
      'to a.b again resolved a.b',
    ],
    globals: {
      current: 'a.c',
      $current: 'a.c',
      params: '{"#":null}',
      transition: 'null',
      lastStartedTransitionId: 2,
      successful: '#2',
      history: '#2',
    },
  },
  'an async onBefore at 1 ticks, a second transition 0 ticks later': {
    events: [
      '#0 onBefore (root)->a.b',
      '#1 onBefore (root)->a.b',
      '#2 onBefore (root)->a.c',
      '#2 onStart (root)->a.c',
      '#2 onSuccess (root)->a.c',
      '#0 onError (root)->a.b SUPERSEDED by #2',
      'to a.c resolved a.c',
      'defaultErrorHandler SUPERSEDED by #2',
      '#1 onError (root)->a.b SUPERSEDED by #2',
      'defaultErrorHandler SUPERSEDED by #2',
      'to a.b rejected SUPERSEDED by #2',
      'to a.b again rejected SUPERSEDED by #2',
    ],
    globals: {
      current: 'a.c',
      $current: 'a.c',
      params: '{"#":null}',
      transition: 'null',
      lastStartedTransitionId: 2,
      successful: '#2',
      history: '#2',
    },
  },
  'an async onBefore at 1 ticks, a second transition 1 ticks later': {
    events: [
      '#0 onBefore (root)->a.b',
      '#1 onBefore (root)->a.b',
      '#2 onBefore (root)->a.c',
      '#0 onStart (root)->a.b',
      '#0 onSuccess (root)->a.b',
      '#2 onStart (root)->a.c',
      'to a.b resolved a.b',
      '#2 onSuccess (root)->a.c',
      '#1 onError (root)->a.b IGNORED',
      'to a.c resolved a.c',
      'to a.b again resolved a.c',
    ],
    globals: {
      current: 'a.c',
      $current: 'a.c',
      params: '{"#":null}',
      transition: 'null',
      lastStartedTransitionId: 2,
      successful: '#2',
      history: '#2',
    },
  },
  'an async onBefore at 1 ticks, a second transition 2 ticks later': {
    events: [
      '#0 onBefore (root)->a.b',
      '#1 onBefore (root)->a.b',
      '#2 onBefore (root)->a.c',
      '#0 onStart (root)->a.b',
      '#0 onSuccess (root)->a.b',
      'to a.b resolved a.b',
      '#2 onStart (root)->a.c',
      '#1 onError (root)->a.b IGNORED',
      '#2 onSuccess (root)->a.c',
      'to a.c resolved a.c',
      'to a.b again resolved a.c',
    ],
    globals: {
      current: 'a.c',
      $current: 'a.c',
      params: '{"#":null}',
      transition: 'null',
      lastStartedTransitionId: 2,
      successful: '#2',
      history: '#2',
    },
  },
  'an async onBefore at 1 ticks, a second transition 3 ticks later': {
    events: [
      '#0 onBefore (root)->a.b',
      '#1 onBefore (root)->a.b',
      '#2 onBefore (root)->a.c',
      '#0 onStart (root)->a.b',
      '#0 onSuccess (root)->a.b',
      'to a.b resolved a.b',
      '#2 onStart (root)->a.c',
      '#1 onError (root)->a.b IGNORED',
      '#2 onSuccess (root)->a.c',
      'to a.c resolved a.c',
      'to a.b again resolved a.b',
    ],
    globals: {
      current: 'a.c',
      $current: 'a.c',
      params: '{"#":null}',
      transition: 'null',
      lastStartedTransitionId: 2,
      successful: '#2',
      history: '#2',
    },
  },
};

const cases: PipelineCase[] = [
  {
    label: 'every phase in order, with state hooks and tree changes',
    states: [
      ...STATES,
      { name: 'f', url: '/f' },
      { name: 'f.g', url: '/g' },
      { name: 'f.h', url: '/h' },
    ],
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      transitionService.onCreate({}, (trans) =>
        trace.log(`onCreate ${String(trans.to().name)}`, trans),
      );

      for (const name of ['f', 'f.g', 'f.h']) {
        Object.assign(router.stateRegistry.get(name)!, {
          onEnter: (trans: PipelineTransition) =>
            trace.log(`state onEnter ${name}`, trans),
          onExit: (trans: PipelineTransition) =>
            trace.log(`state onExit ${name}`, trans),
          onRetain: (trans: PipelineTransition) =>
            trace.log(`state onRetain ${name}`, trans),
        });
      }

      await trace.outcome('to f.g', stateService.transitionTo('f.g'));
      await trace.outcome('to f.h', stateService.transitionTo('f.h'));
      await trace.outcome('to a.b', stateService.transitionTo('a.b'));
    },
    expected: {
      events: [
        '#0 onCreate f.g',
        '#0 onBefore (root)->f.g',
        '#0 onStart (root)->f.g',
        '#0 onRetain (root)',
        '#0 state onEnter f',
        '#0 onEnter f',
        '#0 state onEnter f.g',
        '#0 onEnter f.g',
        '#0 onFinish (root)->f.g',
        '#0 onSuccess (root)->f.g',
        'to f.g resolved f.g',
        '#1 onCreate f.h',
        '#1 onBefore f.g->f.h',
        '#1 onStart f.g->f.h',
        '#1 state onExit f.g',
        '#1 onExit f.g',
        '#1 onRetain (root)',
        '#1 state onRetain f',
        '#1 onRetain f',
        '#1 state onEnter f.h',
        '#1 onEnter f.h',
        '#1 onFinish f.g->f.h',
        '#1 onSuccess f.g->f.h',
        'to f.h resolved f.h',
        '#2 onCreate a.b',
        '#2 onBefore f.h->a.b',
        '#2 onStart f.h->a.b',
        '#2 state onExit f.h',
        '#2 onExit f.h',
        '#2 state onExit f',
        '#2 onExit f',
        '#2 onRetain (root)',
        '#2 onEnter a',
        '#2 onEnter a.b',
        '#2 onFinish f.h->a.b',
        '#2 onSuccess f.h->a.b',
        'to a.b resolved a.b',
      ],
      globals: {
        current: 'a.b',
        $current: 'a.b',
        params: '{"#":null}',
        transition: 'null',
        lastStartedTransitionId: 2,
        successful: '#2',
        history: '#2',
      },
    },
  },
  {
    label: "priority orders a phase's hooks, a transition's own first on ties",
    events: ['onSuccess'],
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      transitionService.onStart({}, (trans) => trace.log('low', trans), {
        priority: -1,
      });
      transitionService.onStart({}, (trans) => trace.log('first', trans));
      transitionService.onStart({}, (trans) => trace.log('high', trans), {
        priority: 10,
      });
      transitionService.onStart({}, (trans) => trace.log('second', trans));

      transitionService.onBefore({}, (trans) => {
        trans.onStart({}, () => trace.log('own', trans));
        trans.onStart({}, () => trace.log('own high', trans), {
          priority: 10,
        });
        trans.onEnter({ entering: 'a' }, () => trace.log('own enter a', trans));
      });

      transitionService.onEnter(
        { entering: 'a.b' },
        (trans) => trace.log('enter a.b', trans),
        { priority: 5 },
      );
      transitionService.onEnter(
        { entering: 'a' },
        (trans) => trace.log('enter a', trans),
        { priority: 1 },
      );
      transitionService.onExit({ exiting: '**' }, (trans, state) =>
        trace.log(`exit ${String(state?.name)}`, trans),
      );
      await trace.outcome('to a.b', stateService.transitionTo('a.b'));
      await trace.outcome('to d', stateService.transitionTo('d', { id: '1' }));
    },
    expected: {
      events: [
        '#0 own high',
        '#0 high',
        '#0 own',
        '#0 first',
        '#0 second',
        '#0 low',
        '#0 enter a',
        '#0 own enter a',
        '#0 enter a.b',
        '#0 onSuccess (root)->a.b',
        'to a.b resolved a.b',
        '#1 own high',
        '#1 high',
        '#1 own',
        '#1 first',
        '#1 second',
        '#1 low',
        '#1 exit a.b',
        '#1 exit a',
        '#1 onSuccess a.b->d',
        'to d resolved d',
      ],
      globals: {
        current: 'd',
        $current: 'd',
        params: '{"#":null,"id":"1"}',
        transition: 'null',
        lastStartedTransitionId: 1,
        successful: '#1',
        history: '#1',
      },
    },
  },
  {
    label:
      'user onBefore hooks interleave with the invalid and ignored built-ins',
    events: ['onSuccess', 'onError'],
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      for (const priority of [-10001, -10000, -9999.5, -9999, -9998, 0])
        transitionService.onBefore(
          {},
          (trans) => trace.log(`before ${priority}`, trans),
          { priority },
        );

      await trace.outcome('to a', stateService.transitionTo('a'));
      await trace.outcome('to a again', stateService.transitionTo('a'));
      await trace.outcome('to abs', stateService.transitionTo('abs'));
      await trace.outcome(
        'to d with no id',
        stateService.transitionTo('d', { id: null }),
      );
    },
    expected: {
      events: [
        '#0 before 0',
        '#0 before -9998',
        '#0 before -9999',
        '#0 before -9999.5',
        '#0 before -10000',
        '#0 before -10001',
        '#0 onSuccess (root)->a',
        'to a resolved a',
        '#1 before 0',
        '#1 before -9998',
        '#1 onError a->a IGNORED',
        'to a again resolved a',
        '#2 before 0',
        '#2 before -9998',
        '#2 before -9999',
        '#2 before -9999.5',
        '#2 onError a->abs INVALID "Cannot transition to abstract state \'abs\'"',
        "defaultErrorHandler ERROR (Error Transition Rejection($id: N type: 4, message: This transition is invalid, detail: Cannot transition to abstract state 'abs'))",
        "to abs rejected ERROR (Error Transition Rejection($id: N type: 4, message: This transition is invalid, detail: Cannot transition to abstract state 'abs'))",
        '#3 before 0',
        '#3 before -9998',
        '#3 before -9999',
        '#3 before -9999.5',
        '#3 before -10000',
        '#3 before -10001',
        '#3 onSuccess a->d',
        'to d with no id resolved d',
      ],
      globals: {
        current: 'd',
        $current: 'd',
        params: '{"#":null,"id":""}',
        transition: 'null',
        lastStartedTransitionId: 3,
        successful: '#3',
        history: '#3',
      },
    },
  },
  ...(
    [
      'onBefore',
      'onStart',
      'onExit',
      'onRetain',
      'onEnter',
      'onFinish',
    ] as const
  ).map((event): PipelineCase => ({
    label: `false from ${event} aborts the transition`,
    expected: FAMILIES[`false from ${event} aborts the transition`],
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      await stateService.transitionTo('a.b');

      transitionService[event]({}, (trans) =>
        custom(trans).abort === true ? false : undefined,
      );

      await trace.outcome(
        'to a.c',
        stateService.transitionTo('a.c', {}, { custom: { abort: true } }),
      );
    },
  })),
  {
    label: 'an async false aborts, and abort() stops the next hook',
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      transitionService.onStart({ to: 'a.b' }, async () => {
        await ticks(2);

        return false;
      });

      await trace.outcome('to a.b', stateService.transitionTo('a.b'));

      transitionService.onStart({ to: 'a.c' }, async (trans) => {
        trans.abort();
        await ticks(1);
        trace.log(`valid after abort ${String(trans.valid())}`, trans);
      });

      await trace.outcome('to a.c', stateService.transitionTo('a.c'));

      const done = stateService.transitionTo('d', { id: '1' });
      await done;
      done.transition?.abort();
      trace.log(`aborted after success: ${String(done.transition?.valid())}`);
    },
    expected: {
      events: [
        '#0 onBefore (root)->a.b',
        '#0 onStart (root)->a.b',
        '#0 onError (root)->a.b ABORTED "Hook aborted transition"',
        'to a.b rejected ABORTED "Hook aborted transition"',
        '#1 onBefore (root)->a.c',
        '#1 onStart (root)->a.c',
        '#1 valid after abort true',
        'to a.c rejected ABORTED',
        '#2 onBefore (root)->d',
        '#2 onStart (root)->d',
        '#2 onRetain (root)',
        '#2 onEnter d',
        '#2 onFinish (root)->d',
        '#2 onSuccess (root)->d',
        'aborted after success: true',
      ],
      globals: {
        current: 'd',
        $current: 'd',
        params: '{"#":null,"id":"1"}',
        transition: 'null',
        lastStartedTransitionId: 2,
        successful: '#2',
        history: '#2',
      },
    },
  },
  {
    label:
      'a throw or rejection errors the transition; SUCCESS and ERROR hooks only log theirs',
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      transitionService.onStart({ to: 'a.b' }, () => {
        throw new Error('start threw');
      });
      transitionService.onEnter({ entering: 'a.c' }, async () => {
        await ticks(1);
        throw new Error('enter rejected');
      });
      transitionService.onFinish({ to: 'd' }, () =>
        Promise.reject(new Error('finish rejected')),
      );
      transitionService.onSuccess({ to: 'p' }, () => {
        throw new Error('success threw');
      });
      transitionService.onSuccess({ to: 'p' }, () =>
        Promise.reject(new Error('success rejected')),
      );
      transitionService.onError({ to: 'a.b' }, () => {
        throw new Error('error threw');
      });

      await trace.outcome('to a.b', stateService.transitionTo('a.b'));
      await trace.outcome('to a.c', stateService.transitionTo('a.c'));
      await trace.outcome('to d', stateService.transitionTo('d', { id: '1' }));
      await trace.outcome('to p', stateService.transitionTo('p', { pid: '1' }));
    },
    expected: {
      events: [
        '#0 onBefore (root)->a.b',
        '#0 onStart (root)->a.b',
        '#0 onError (root)->a.b ERROR (Error start threw)',
        'defaultErrorHandler ERROR (Error error threw)',
        'defaultErrorHandler ERROR (Error start threw)',
        'to a.b rejected ERROR (Error start threw)',
        '#1 onBefore (root)->a.c',
        '#1 onStart (root)->a.c',
        '#1 onRetain (root)',
        '#1 onEnter a',
        '#1 onEnter a.c',
        '#1 onError (root)->a.c ERROR (Error enter rejected)',
        'defaultErrorHandler ERROR (Error enter rejected)',
        'to a.c rejected ERROR (Error enter rejected)',
        '#2 onBefore (root)->d',
        '#2 onStart (root)->d',
        '#2 onRetain (root)',
        '#2 onEnter d',
        '#2 onFinish (root)->d',
        '#2 onError (root)->d ERROR (Error finish rejected)',
        'defaultErrorHandler ERROR (Error finish rejected)',
        'to d rejected ERROR (Error finish rejected)',
        '#3 onBefore (root)->p',
        '#3 onStart (root)->p',
        '#3 onRetain (root)',
        '#3 onEnter p',
        '#3 onFinish (root)->p',
        '#3 onSuccess (root)->p',
        'defaultErrorHandler ERROR (Error success threw)',
        'defaultErrorHandler ERROR (Error success rejected)',
        'to p resolved p',
      ],
      globals: {
        current: 'p',
        $current: 'p',
        params: '{"#":null,"pid":"1"}',
        transition: 'null',
        lastStartedTransitionId: 3,
        successful: '#3',
        history: '#3',
      },
    },
  },
  {
    label:
      'an onCreate throw escapes create(), and an unknown target rejects INVALID',
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      transitionService.onCreate({ to: 'a.c' }, () => {
        throw new Error('create threw');
      });

      try {
        await stateService.transitionTo('a.c');
      } catch (error) {
        trace.log(`transitionTo threw ${trace.describe(error)}`);
      }

      await trace.outcome('to nowhere', stateService.transitionTo('nowhere'));

      try {
        transitionService.create(
          stateService.getCurrentPath(),
          stateService.target('nowhere'),
        );
      } catch (error) {
        trace.log(`create threw ${trace.describe(error)}`);
      }

      await trace.outcome('to a.b', stateService.transitionTo('a.b'));
    },
    expected: {
      events: [
        'transitionTo threw ERROR (Error create threw)',
        'to nowhere rejected INVALID "No such state \'nowhere\'"',
        "create threw Error No such state 'nowhere'",
        '#1 onBefore (root)->a.b',
        '#1 onStart (root)->a.b',
        '#1 onRetain (root)',
        '#1 onEnter a',
        '#1 onEnter a.b',
        '#1 onFinish (root)->a.b',
        '#1 onSuccess (root)->a.b',
        'to a.b resolved a.b',
      ],
      globals: {
        current: 'a.b',
        $current: 'a.b',
        params: '{"#":null}',
        transition: 'null',
        lastStartedTransitionId: 1,
        successful: '#1',
        history: '#1',
      },
    },
  },
  {
    label:
      'a hook redirect, sync or async, and redirectTo as a name, object or function',
    states: [
      ...STATES,
      { name: 'r1', url: '/r1', redirectTo: 'a.b' },
      {
        name: 'r2',
        url: '/r2',
        redirectTo: { state: 'd', params: { id: '7' } },
      },
      {
        name: 'r3',
        url: '/r3/:pid',
        redirectTo: (trans) =>
          trans.params().pid === '9' ? undefined : { params: { pid: '9' } },
      },
      { name: 'r4', url: '/r4', redirectTo: () => 'a.c' },
      {
        name: 'r5',
        url: '/r5',
        redirectTo: async () => {
          await ticks(1);

          return { state: 'p', params: { pid: '5' } };
        },
      },
      { name: 'r6', url: '/r6', redirectTo: () => undefined },
      { name: 'r7', url: '/r7', redirectTo: () => ({}) },
    ],
    events: ['onBefore', 'onSuccess', 'onError'],
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      transitionService.onBefore({ to: 'a' }, () =>
        stateService.target('a.c', {}, { custom: { hop: 'sync' } }),
      );
      transitionService.onStart({ to: 'a.c' }, async (trans) => {
        await ticks(2);

        return custom(trans).hop === 'sync'
          ? stateService.target('d', { id: '3' })
          : undefined;
      });
      transitionService.onSuccess({}, (trans) => {
        trace.log(
          `from #${String(trans.redirectedFrom()?.$id)} original #${trans.originalTransition().$id} source ${String(trans.options().source)} location ${String(trans.options().location)} custom ${JSON.stringify(trans.options().custom)}`,
          trans,
        );
      });

      for (const to of ['a', 'r1', 'r2', 'r4', 'r5', 'r6', 'r7'])
        await trace.outcome(
          `to ${to}`,
          stateService.transitionTo(to, {}, { custom: { from: to } }),
        );

      await trace.outcome(
        'to r3',
        stateService.transitionTo('r3', { pid: '1' }, { source: 'url' }),
      );
    },
    expected: {
      events: [
        '#0 onBefore (root)->a',
        '#0 onError (root)->a REDIRECTED a.c {}',
        '#1 onBefore (root)->a.c',
        '#1 onError (root)->a.c REDIRECTED d {"id":"3"}',
        '#2 onBefore (root)->d',
        '#2 onSuccess (root)->d',
        '#2 from #1 original #0 source redirect location true custom {"hop":"sync"}',
        'to a resolved d',
        '#3 onBefore d->r1',
        '#3 onError d->r1 REDIRECTED a.b {"#":null}',
        '#4 onBefore d->a.b',
        '#4 onSuccess d->a.b',
        '#4 from #3 original #3 source redirect location true custom {"from":"r1"}',
        'to r1 resolved a.b',
        '#5 onBefore a.b->r2',
        '#5 onError a.b->r2 REDIRECTED d {"id":"7"}',
        '#6 onBefore a.b->d',
        '#6 onSuccess a.b->d',
        '#6 from #5 original #5 source redirect location true custom {"from":"r2"}',
        'to r2 resolved d',
        '#7 onBefore d->r4',
        '#7 onError d->r4 REDIRECTED a.c {"#":null}',
        '#8 onBefore d->a.c',
        '#8 onSuccess d->a.c',
        '#8 from #7 original #7 source redirect location true custom {"from":"r4"}',
        'to r4 resolved a.c',
        '#9 onBefore a.c->r5',
        '#9 onError a.c->r5 REDIRECTED p {"pid":"5"}',
        '#10 onBefore a.c->p',
        '#10 onSuccess a.c->p',
        '#10 from #9 original #9 source redirect location true custom {"from":"r5"}',
        'to r5 resolved p',
        '#11 onBefore p->r6',
        '#11 onSuccess p->r6',
        '#11 from #undefined original #11 source unknown location true custom {"from":"r6"}',
        'to r6 resolved r6',
        '#12 onBefore r6->r7',
        '#12 onSuccess r6->r7',
        '#12 from #undefined original #12 source unknown location true custom {"from":"r7"}',
        'to r7 resolved r7',
        '#13 onBefore r7->r3',
        '#13 onError r7->r3 REDIRECTED r3 {"pid":"9"}',
        '#14 onBefore r7->r3',
        '#14 onSuccess r7->r3',
        '#14 from #13 original #13 source redirect location replace custom {}',
        'to r3 resolved r3',
      ],
      globals: {
        current: 'r3',
        $current: 'r3',
        params: '{"#":null,"pid":"9"}',
        transition: 'null',
        lastStartedTransitionId: 14,
        successful: '#14',
        history: '#14',
      },
    },
  },
  {
    label: 'a redirect loop stops after 20 redirects',
    states: [
      ...STATES,
      { name: 'loop1', url: '/l1', redirectTo: 'loop2' },
      { name: 'loop2', url: '/l2', redirectTo: 'loop1' },
    ],
    events: ['onError'],
    async run({ router }, trace) {
      await trace.outcome(
        'to loop1',
        router.stateService.transitionTo('loop1'),
      );
    },
    expected: {
      events: [
        '#0 onError (root)->loop1 REDIRECTED loop2 {"#":null}',
        '#1 onError (root)->loop2 REDIRECTED loop1 {"#":null}',
        '#2 onError (root)->loop1 REDIRECTED loop2 {"#":null}',
        '#3 onError (root)->loop2 REDIRECTED loop1 {"#":null}',
        '#4 onError (root)->loop1 REDIRECTED loop2 {"#":null}',
        '#5 onError (root)->loop2 REDIRECTED loop1 {"#":null}',
        '#6 onError (root)->loop1 REDIRECTED loop2 {"#":null}',
        '#7 onError (root)->loop2 REDIRECTED loop1 {"#":null}',
        '#8 onError (root)->loop1 REDIRECTED loop2 {"#":null}',
        '#9 onError (root)->loop2 REDIRECTED loop1 {"#":null}',
        '#10 onError (root)->loop1 REDIRECTED loop2 {"#":null}',
        '#11 onError (root)->loop2 REDIRECTED loop1 {"#":null}',
        '#12 onError (root)->loop1 REDIRECTED loop2 {"#":null}',
        '#13 onError (root)->loop2 REDIRECTED loop1 {"#":null}',
        '#14 onError (root)->loop1 REDIRECTED loop2 {"#":null}',
        '#15 onError (root)->loop2 REDIRECTED loop1 {"#":null}',
        '#16 onError (root)->loop1 REDIRECTED loop2 {"#":null}',
        '#17 onError (root)->loop2 REDIRECTED loop1 {"#":null}',
        '#18 onError (root)->loop1 REDIRECTED loop2 {"#":null}',
        '#19 onError (root)->loop2 REDIRECTED loop1 {"#":null}',
        '#20 onError (root)->loop1 REDIRECTED loop2 {"#":null}',
        'to loop1 rejected Error Too many consecutive Transition redirects (20+)',
      ],
      globals: {
        current: '(root)',
        $current: '',
        params: '{}',
        transition: 'null',
        lastStartedTransitionId: 20,
        successful: 'undefined',
        history: '#20',
      },
    },
  },
  {
    label:
      "create().run() alone rejects with a redirect's rejection, without following it",
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      transitionService.onBefore({ to: 'a.b' }, () =>
        stateService.target('a.c'),
      );

      const trans = transitionService.create(
        stateService.getCurrentPath(),
        stateService.target('a.b'),
      );

      await trace.outcome('run', trans.run());
      trace.log(`error ${trace.describe(trans.error())}`, trans);
    },
    expected: {
      events: [
        '#0 onBefore (root)->a.b',
        '#0 onError (root)->a.b REDIRECTED a.c {}',
        'run rejected REDIRECTED a.c {}',
        '#0 error REDIRECTED a.c {}',
      ],
      globals: {
        current: '(root)',
        $current: '',
        params: '{}',
        transition: 'undefined',
        lastStartedTransitionId: -1,
        successful: 'undefined',
        history: 'undefined',
      },
    },
  },
  {
    label:
      'a newer transition supersedes one in flight; isActive tells a hook across an await',
    async run({ router }, trace) {
      const { globals, stateService, transitionService } = router;

      transitionService.onStart({ to: 'a.b' }, async (trans) => {
        trace.log(`active ${String(trans.isActive())}`, trans);
        await ticks(3);
        trace.log(
          `active ${String(trans.isActive())} in flight #${String(globals.transition?.$id)}`,
          trans,
        );
      });

      const first = trace.outcome('to a.b', stateService.transitionTo('a.b'));
      await ticks(2);
      const second = trace.outcome('to a.c', stateService.transitionTo('a.c'));
      await Promise.all([first, second]);
    },
    expected: {
      events: [
        '#0 onBefore (root)->a.b',
        '#0 onStart (root)->a.b',
        '#0 active true',
        '#1 onBefore (root)->a.c',
        '#1 onStart (root)->a.c',
        '#1 onRetain (root)',
        '#1 onEnter a',
        '#1 onEnter a.c',
        '#1 onFinish (root)->a.c',
        '#0 active false in flight #1',
        '#1 onSuccess (root)->a.c',
        'to a.c resolved a.c',
        '#0 onError (root)->a.b SUPERSEDED by #1',
        'defaultErrorHandler SUPERSEDED by #1',
        'to a.b rejected SUPERSEDED by #1',
      ],
      globals: {
        current: 'a.c',
        $current: 'a.c',
        params: '{"#":null}',
        transition: 'null',
        lastStartedTransitionId: 1,
        successful: '#1',
        history: '#1',
      },
    },
  },
  {
    label: 'supercede: false ignores a transition while one is in flight',
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      transitionService.onStart({ to: 'a.b' }, () => ticks(2));

      const first = trace.outcome('to a.b', stateService.transitionTo('a.b'));
      await ticks(1);

      await trace.outcome(
        'to a.c',
        stateService.transitionTo('a.c', {}, { supercede: false }),
      );
      await first;
    },
    expected: {
      events: [
        '#0 onBefore (root)->a.b',
        '#0 onStart (root)->a.b',
        'to a.c rejected IGNORED "Another transition is in progress and supercede has been set to false in TransitionOptions for the transition. So the transition was ignored in favour of the existing one in progress."',
        '#0 onRetain (root)',
        '#0 onEnter a',
        '#0 onEnter a.b',
        '#0 onFinish (root)->a.b',
        '#0 onSuccess (root)->a.b',
        'to a.b resolved a.b',
      ],
      globals: {
        current: 'a.b',
        $current: 'a.b',
        params: '{"#":null}',
        transition: 'null',
        lastStartedTransitionId: 0,
        successful: '#0',
        history: '#0',
      },
    },
  },
  {
    label:
      'ignored: the same as current, the same as pending, and back to current aborts the pending one',
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      await trace.outcome('to a.b', stateService.transitionTo('a.b'));
      await trace.outcome('to a.b again', stateService.transitionTo('a.b'));

      transitionService.onStart({ to: 'a.c' }, async (trans) => {
        trace.log(`ignored ${String(trans.ignored())}`, trans);
        await ticks(3);
      });

      const pending = trace.outcome('to a.c', stateService.transitionTo('a.c'));
      await ticks(1);
      await trace.outcome('to a.c again', stateService.transitionTo('a.c'));
      await pending;

      transitionService.onStart({ to: 'a.b' }, () => ticks(3));

      const aborted = trace.outcome(
        'back to a.b',
        stateService.transitionTo('a.b'),
      );

      await ticks(1);
      await trace.outcome('to a.c once more', stateService.transitionTo('a.c'));
      await aborted;
    },
    expected: {
      events: [
        '#0 onBefore (root)->a.b',
        '#0 onStart (root)->a.b',
        '#0 onRetain (root)',
        '#0 onEnter a',
        '#0 onEnter a.b',
        '#0 onFinish (root)->a.b',
        '#0 onSuccess (root)->a.b',
        'to a.b resolved a.b',
        '#1 onBefore a.b->a.b',
        '#1 onError a.b->a.b IGNORED',
        'to a.b again resolved a.b',
        '#2 onBefore a.b->a.c',
        '#2 onStart a.b->a.c',
        '#2 ignored true',
        '#3 onBefore a.b->a.c',
        '#2 onExit a.b',
        '#2 onRetain (root)',
        '#2 onRetain a',
        '#2 onEnter a.c',
        '#3 onError a.b->a.c IGNORED',
        '#2 onFinish a.b->a.c',
        'to a.c again resolved a.b',
        '#2 onSuccess a.b->a.c',
        'to a.c resolved a.c',
        '#4 onBefore a.c->a.b',
        '#4 onStart a.c->a.b',
        '#5 onBefore a.c->a.c',
        '#5 onError a.c->a.c IGNORED',
        'to a.c once more resolved a.c',
        'back to a.b rejected ABORTED',
      ],
      globals: {
        current: 'a.c',
        $current: 'a.c',
        params: '{"#":null}',
        transition: 'null',
        lastStartedTransitionId: 4,
        successful: '#2',
        history: '#4',
      },
    },
  },
  ...[0, 1].flatMap((wait) =>
    [0, 1, 2, 3].map((gap): PipelineCase => ({
      label: `an async onBefore at ${wait} ticks, a second transition ${gap} ticks later`,
      expected:
        FAMILIES[
          `an async onBefore at ${wait} ticks, a second transition ${gap} ticks later`
        ],
      events: ['onBefore', 'onStart', 'onSuccess', 'onError'],
      async run({ router }, trace) {
        const { stateService, transitionService } = router;

        transitionService.onBefore({}, () => ticks(wait));

        const first = trace.outcome('to a.b', stateService.transitionTo('a.b'));
        await ticks(gap);

        const second = trace.outcome(
          'to a.b again',
          stateService.transitionTo('a.b'),
        );

        await ticks(gap);
        const third = trace.outcome('to a.c', stateService.transitionTo('a.c'));
        await Promise.all([first, second, third]);
      },
    })),
  ),
  {
    label:
      'a dynamic param change retains its state; others and reloads enter it again',
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      transitionService.onStart({}, (trans) =>
        trace.log(
          `dynamic ${String(trans.dynamic())} changed ${JSON.stringify(trans.paramsChanged())}`,
          trans,
        ),
      );

      await trace.outcome('to e', stateService.transitionTo('e'));
      await trace.outcome(
        'to e q=2',
        stateService.transitionTo('e', { q: '2' }),
      );
      await trace.outcome(
        'reload e q=3',
        stateService.transitionTo('e', { q: '3' }, { reload: true }),
      );
      await trace.outcome(
        'to d 1',
        stateService.transitionTo('d', { id: '1' }),
      );
      await trace.outcome(
        'to d 2',
        stateService.transitionTo('d', { id: '2' }),
      );
      await trace.outcome(
        'reload d',
        stateService.transitionTo('d', { id: '2' }, { reload: 'd' }),
      );
      // '' names the root, so core reloads the whole tree; false is no reload.
      await trace.outcome(
        "reload ''",
        stateService.transitionTo('d', { id: '2' }, { reload: '' }),
      );
      await trace.outcome(
        'reload false',
        stateService.transitionTo('d', { id: '2' }, { reload: false }),
      );
    },
    expected: {
      events: [
        '#0 onBefore (root)->e',
        '#0 onStart (root)->e',
        '#0 dynamic false changed {"q":"1"}',
        '#0 onRetain (root)',
        '#0 onEnter e',
        '#0 onFinish (root)->e',
        '#0 onSuccess (root)->e',
        'to e resolved e',
        '#1 onBefore e->e',
        '#1 onStart e->e',
        '#1 dynamic true changed {"q":"2"}',
        '#1 onRetain (root)',
        '#1 onRetain e',
        '#1 onFinish e->e',
        '#1 onSuccess e->e',
        'to e q=2 resolved e',
        '#2 onBefore e->e',
        '#2 onStart e->e',
        '#2 dynamic false changed {"q":"3"}',
        '#2 onExit e',
        '#2 onExit (root)',
        '#2 onEnter (root)',
        '#2 onEnter e',
        '#2 onFinish e->e',
        '#2 onSuccess e->e',
        'reload e q=3 resolved e',
        '#3 onBefore e->d',
        '#3 onStart e->d',
        '#3 dynamic false changed {"id":"1"}',
        '#3 onExit e',
        '#3 onRetain (root)',
        '#3 onEnter d',
        '#3 onFinish e->d',
        '#3 onSuccess e->d',
        'to d 1 resolved d',
        '#4 onBefore d->d',
        '#4 onStart d->d',
        '#4 dynamic false changed {"id":"2"}',
        '#4 onExit d',
        '#4 onRetain (root)',
        '#4 onEnter d',
        '#4 onFinish d->d',
        '#4 onSuccess d->d',
        'to d 2 resolved d',
        '#5 onBefore d->d',
        '#5 onStart d->d',
        '#5 dynamic false changed {}',
        '#5 onExit d',
        '#5 onRetain (root)',
        '#5 onEnter d',
        '#5 onFinish d->d',
        '#5 onSuccess d->d',
        'reload d resolved d',
        '#6 onBefore d->d',
        '#6 onStart d->d',
        '#6 dynamic false changed {}',
        '#6 onExit d',
        '#6 onExit (root)',
        '#6 onEnter (root)',
        '#6 onEnter d',
        '#6 onFinish d->d',
        '#6 onSuccess d->d',
        "reload '' resolved d",
        '#7 onBefore d->d',
        '#7 onError d->d IGNORED',
        'reload false resolved d',
      ],
      globals: {
        current: 'd',
        $current: 'd',
        params: '{"#":null,"id":"2"}',
        transition: 'null',
        lastStartedTransitionId: 6,
        successful: '#6',
        history: '#6',
      },
    },
  },
  {
    label: 'inherit keeps the current params a target omits',
    events: ['onSuccess'],
    async run({ router }, trace) {
      const { globals, stateService } = router;

      await trace.outcome(
        'to p.q',
        stateService.transitionTo('p.q', { pid: '1', qid: '2', flag: true }),
      );
      await trace.outcome(
        'inherit qid',
        stateService.transitionTo('p.q', { qid: '3' }, { inherit: true }),
      );
      trace.log(`params ${JSON.stringify(globals.params)}`);
      await trace.outcome(
        'no inherit',
        stateService.transitionTo('p.q', { qid: '4' }),
      );
      trace.log(`params ${JSON.stringify(globals.params)}`);
    },
    expected: {
      events: [
        '#0 onSuccess (root)->p.q',
        'to p.q resolved p.q',
        '#1 onSuccess p.q->p.q',
        'inherit qid resolved p.q',
        'params {"#":null,"pid":"1","qid":"3","flag":true}',
        "defaultErrorHandler ERROR (Error Transition Rejection($id: N type: 4, message: This transition is invalid, detail: The following parameter values are not valid for state 'p.q': [pid:undefined]))",
        "no inherit rejected ERROR (Error Transition Rejection($id: N type: 4, message: This transition is invalid, detail: The following parameter values are not valid for state 'p.q': [pid:undefined]))",
        'params {"#":null,"pid":"1","qid":"3","flag":true}',
      ],
      globals: {
        current: 'p.q',
        $current: 'p.q',
        params: '{"#":null,"pid":"1","qid":"3","flag":true}',
        transition: 'null',
        lastStartedTransitionId: 1,
        successful: '#1',
        history: '#1',
      },
    },
  },
  {
    label: 'accessors at each phase, through a redirect and an error',
    states: [...STATES, { name: 'r', url: '/r', redirectTo: 'a.c' }],
    events: [],
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      for (const event of [
        'onBefore',
        'onStart',
        'onSuccess',
        'onError',
      ] as const)
        transitionService[event]({}, (trans) => {
          trace.log(
            `${event} ${JSON.stringify(snapshot(trans, trace))}`,
            trans,
          );
          trace.log(`router ${String(trans.router === router)}`, trans);
        });

      transitionService.onEnter({ entering: 'd' }, () => {
        throw new Error('no d');
      });

      await trace.outcome(
        'to a.b',
        stateService.transitionTo('a.b', {}, { custom: { tag: 1 } }),
      );
      await trace.outcome(
        'to r',
        stateService.transitionTo(
          'r',
          {},
          { custom: { tag: 2 }, location: 'replace' },
        ),
      );
      await trace.outcome('to d', stateService.transitionTo('d', { id: 'x' }));
      await trace.outcome(
        'reload p.q',
        stateService.transitionTo(
          'p.q',
          { pid: '1', qid: '2' },
          { reload: 'p' },
        ),
      );
    },
    expected: {
      events: [
        '#0 onBefore {"string":"Transition#0( \'\'{} -> \'a.b\'{} )","to":"a.b","from":"","params":{"#":null},"fromParams":{},"paramsChanged":{},"entering":["a","a.b"],"exiting":[],"retained":["(root)"],"options":{"custom":{"tag":1},"source":"unknown","reload":"false","inherit":false,"location":true,"supercede":true},"redirectedFrom":null,"original":0,"error":"none","isActive":false,"valid":true,"ignored":false,"dynamic":false,"isA":true,"target":{"name":"a.b","params":{}},"treeChanges":{"from":[["",{}]],"to":[["",{"#":null}],["a",{}],["a.b",{}]],"retained":[["",{}]],"exiting":[],"entering":[["a",{}],["a.b",{}]]}}',
        '#0 router true',
        '#0 onStart {"string":"Transition#0( \'\'{} -> \'a.b\'{} )","to":"a.b","from":"","params":{"#":null},"fromParams":{},"paramsChanged":{},"entering":["a","a.b"],"exiting":[],"retained":["(root)"],"options":{"custom":{"tag":1},"source":"unknown","reload":"false","inherit":false,"location":true,"supercede":true},"redirectedFrom":null,"original":0,"error":"none","isActive":true,"valid":true,"ignored":true,"dynamic":false,"isA":true,"target":{"name":"a.b","params":{}},"treeChanges":{"from":[["",{}]],"to":[["",{"#":null}],["a",{}],["a.b",{}]],"retained":[["",{}]],"exiting":[],"entering":[["a",{}],["a.b",{}]]}}',
        '#0 router true',
        '#0 onSuccess {"string":"Transition#0( \'\'{} -> \'a.b\'{} )","to":"a.b","from":"","params":{"#":null},"fromParams":{},"paramsChanged":{},"entering":["a","a.b"],"exiting":[],"retained":["(root)"],"options":{"custom":{"tag":1},"source":"unknown","reload":"false","inherit":false,"location":true,"supercede":true},"redirectedFrom":null,"original":0,"error":"none","isActive":true,"valid":true,"ignored":true,"dynamic":false,"isA":true,"target":{"name":"a.b","params":{}},"treeChanges":{"from":[["",{}]],"to":[["",{"#":null}],["a",{}],["a.b",{}]],"retained":[["",{}]],"exiting":[],"entering":[["a",{}],["a.b",{}]]}}',
        '#0 router true',
        'to a.b resolved a.b',
        '#1 onBefore {"string":"Transition#1( \'a.b\'{} -> \'r\'{} )","to":"r","from":"a.b","params":{"#":null},"fromParams":{"#":null},"paramsChanged":{},"entering":["r"],"exiting":["a.b","a"],"retained":["(root)"],"options":{"custom":{"tag":2},"source":"unknown","reload":"false","inherit":false,"location":"replace","supercede":true},"redirectedFrom":null,"original":1,"error":"none","isActive":false,"valid":true,"ignored":false,"dynamic":false,"isA":false,"target":{"name":"r","params":{}},"treeChanges":{"from":[["",{"#":null}],["a",{}],["a.b",{}]],"to":[["",{"#":null}],["r",{}]],"retained":[["",{"#":null}]],"exiting":[["a",{}],["a.b",{}]],"entering":[["r",{}]]}}',
        '#1 router true',
        '#1 onError {"string":"Transition#1( \'a.b\'{} -> \'r\'{} )","to":"r","from":"a.b","params":{"#":null},"fromParams":{"#":null},"paramsChanged":{},"entering":["r"],"exiting":["a.b","a"],"retained":["(root)"],"options":{"custom":{"tag":2},"source":"unknown","reload":"false","inherit":false,"location":"replace","supercede":true},"redirectedFrom":null,"original":1,"error":"REDIRECTED a.c {\\"#\\":null}","isActive":true,"valid":true,"ignored":true,"dynamic":false,"isA":false,"target":{"name":"r","params":{}},"treeChanges":{"from":[["",{"#":null}],["a",{}],["a.b",{}]],"to":[["",{"#":null}],["r",{}]],"retained":[["",{"#":null}]],"exiting":[["a",{}],["a.b",{}]],"entering":[["r",{}]]}}',
        '#1 router true',
        '#2 onBefore {"string":"Transition#2( \'a.b\'{} -> \'a.c\'{} )","to":"a.c","from":"a.b","params":{"#":null},"fromParams":{"#":null},"paramsChanged":{},"entering":["a.c"],"exiting":["a.b"],"retained":["(root)","a"],"options":{"custom":{"tag":2},"source":"redirect","reload":"false","inherit":false,"location":"replace","supercede":true},"redirectedFrom":1,"original":1,"error":"none","isActive":false,"valid":true,"ignored":false,"dynamic":false,"isA":true,"target":{"name":"a.c","params":{"#":null}},"treeChanges":{"from":[["",{"#":null}],["a",{}],["a.b",{}]],"to":[["",{"#":null}],["a",{}],["a.c",{}]],"retained":[["",{"#":null}],["a",{}]],"exiting":[["a.b",{}]],"entering":[["a.c",{}]]}}',
        '#2 router true',
        '#2 onStart {"string":"Transition#2( \'a.b\'{} -> \'a.c\'{} )","to":"a.c","from":"a.b","params":{"#":null},"fromParams":{"#":null},"paramsChanged":{},"entering":["a.c"],"exiting":["a.b"],"retained":["(root)","a"],"options":{"custom":{"tag":2},"source":"redirect","reload":"false","inherit":false,"location":"replace","supercede":true},"redirectedFrom":1,"original":1,"error":"none","isActive":true,"valid":true,"ignored":true,"dynamic":false,"isA":true,"target":{"name":"a.c","params":{"#":null}},"treeChanges":{"from":[["",{"#":null}],["a",{}],["a.b",{}]],"to":[["",{"#":null}],["a",{}],["a.c",{}]],"retained":[["",{"#":null}],["a",{}]],"exiting":[["a.b",{}]],"entering":[["a.c",{}]]}}',
        '#2 router true',
        '#2 onSuccess {"string":"Transition#2( \'a.b\'{} -> \'a.c\'{} )","to":"a.c","from":"a.b","params":{"#":null},"fromParams":{"#":null},"paramsChanged":{},"entering":["a.c"],"exiting":["a.b"],"retained":["(root)","a"],"options":{"custom":{"tag":2},"source":"redirect","reload":"false","inherit":false,"location":"replace","supercede":true},"redirectedFrom":1,"original":1,"error":"none","isActive":true,"valid":true,"ignored":true,"dynamic":false,"isA":true,"target":{"name":"a.c","params":{"#":null}},"treeChanges":{"from":[["",{"#":null}],["a",{}],["a.b",{}]],"to":[["",{"#":null}],["a",{}],["a.c",{}]],"retained":[["",{"#":null}],["a",{}]],"exiting":[["a.b",{}]],"entering":[["a.c",{}]]}}',
        '#2 router true',
        'to r resolved a.c',
        '#3 onBefore {"string":"Transition#3( \'a.c\'{} -> \'d\'{\\"id\\":\\"x\\"} )","to":"d","from":"a.c","params":{"#":null,"id":"x"},"fromParams":{"#":null},"paramsChanged":{"id":"x"},"entering":["d"],"exiting":["a.c","a"],"retained":["(root)"],"options":{"custom":{},"source":"unknown","reload":"false","inherit":false,"location":true,"supercede":true},"redirectedFrom":null,"original":3,"error":"none","isActive":false,"valid":true,"ignored":false,"dynamic":false,"isA":false,"target":{"name":"d","params":{"id":"x"}},"treeChanges":{"from":[["",{"#":null}],["a",{}],["a.c",{}]],"to":[["",{"#":null}],["d",{"id":"x"}]],"retained":[["",{"#":null}]],"exiting":[["a",{}],["a.c",{}]],"entering":[["d",{"id":"x"}]]}}',
        '#3 router true',
        '#3 onStart {"string":"Transition#3( \'a.c\'{} -> \'d\'{\\"id\\":\\"x\\"} )","to":"d","from":"a.c","params":{"#":null,"id":"x"},"fromParams":{"#":null},"paramsChanged":{"id":"x"},"entering":["d"],"exiting":["a.c","a"],"retained":["(root)"],"options":{"custom":{},"source":"unknown","reload":"false","inherit":false,"location":true,"supercede":true},"redirectedFrom":null,"original":3,"error":"none","isActive":true,"valid":true,"ignored":true,"dynamic":false,"isA":false,"target":{"name":"d","params":{"id":"x"}},"treeChanges":{"from":[["",{"#":null}],["a",{}],["a.c",{}]],"to":[["",{"#":null}],["d",{"id":"x"}]],"retained":[["",{"#":null}]],"exiting":[["a",{}],["a.c",{}]],"entering":[["d",{"id":"x"}]]}}',
        '#3 router true',
        '#3 onError {"string":"Transition#3( \'a.c\'{} -> \'d\'{\\"id\\":\\"x\\"} )","to":"d","from":"a.c","params":{"#":null,"id":"x"},"fromParams":{"#":null},"paramsChanged":{"id":"x"},"entering":["d"],"exiting":["a.c","a"],"retained":["(root)"],"options":{"custom":{},"source":"unknown","reload":"false","inherit":false,"location":true,"supercede":true},"redirectedFrom":null,"original":3,"error":"ERROR (Error no d)","isActive":true,"valid":true,"ignored":true,"dynamic":false,"isA":false,"target":{"name":"d","params":{"id":"x"}},"treeChanges":{"from":[["",{"#":null}],["a",{}],["a.c",{}]],"to":[["",{"#":null}],["d",{"id":"x"}]],"retained":[["",{"#":null}]],"exiting":[["a",{}],["a.c",{}]],"entering":[["d",{"id":"x"}]]}}',
        '#3 router true',
        'defaultErrorHandler ERROR (Error no d)',
        'to d rejected ERROR (Error no d)',
        '#4 onBefore {"string":"Transition#4( \'a.c\'{} -> \'p.q\'{\\"pid\\":\\"1\\",\\"qid\\":\\"2\\"} )","to":"p.q","from":"a.c","params":{"#":null,"pid":"1","qid":"2"},"fromParams":{"#":null},"paramsChanged":{"pid":"1","qid":"2"},"entering":["p","p.q"],"exiting":["a.c","a"],"retained":["(root)"],"options":{"custom":{},"source":"unknown","reload":"p","inherit":false,"location":true,"supercede":true},"redirectedFrom":null,"original":4,"error":"none","isActive":false,"valid":true,"ignored":false,"dynamic":false,"isA":false,"target":{"name":"p.q","params":{"pid":"1","qid":"2"}},"treeChanges":{"from":[["",{"#":null}],["a",{}],["a.c",{}]],"to":[["",{"#":null}],["p",{"pid":"1"}],["p.q",{"qid":"2"}]],"retained":[["",{"#":null}]],"exiting":[["a",{}],["a.c",{}]],"entering":[["p",{"pid":"1"}],["p.q",{"qid":"2"}]]}}',
        '#4 router true',
        '#4 onStart {"string":"Transition#4( \'a.c\'{} -> \'p.q\'{\\"pid\\":\\"1\\",\\"qid\\":\\"2\\"} )","to":"p.q","from":"a.c","params":{"#":null,"pid":"1","qid":"2"},"fromParams":{"#":null},"paramsChanged":{"pid":"1","qid":"2"},"entering":["p","p.q"],"exiting":["a.c","a"],"retained":["(root)"],"options":{"custom":{},"source":"unknown","reload":"p","inherit":false,"location":true,"supercede":true},"redirectedFrom":null,"original":4,"error":"none","isActive":true,"valid":true,"ignored":false,"dynamic":false,"isA":false,"target":{"name":"p.q","params":{"pid":"1","qid":"2"}},"treeChanges":{"from":[["",{"#":null}],["a",{}],["a.c",{}]],"to":[["",{"#":null}],["p",{"pid":"1"}],["p.q",{"qid":"2"}]],"retained":[["",{"#":null}]],"exiting":[["a",{}],["a.c",{}]],"entering":[["p",{"pid":"1"}],["p.q",{"qid":"2"}]]}}',
        '#4 router true',
        '#4 onSuccess {"string":"Transition#4( \'a.c\'{} -> \'p.q\'{\\"pid\\":\\"1\\",\\"qid\\":\\"2\\"} )","to":"p.q","from":"a.c","params":{"#":null,"pid":"1","qid":"2"},"fromParams":{"#":null},"paramsChanged":{"pid":"1","qid":"2"},"entering":["p","p.q"],"exiting":["a.c","a"],"retained":["(root)"],"options":{"custom":{},"source":"unknown","reload":"p","inherit":false,"location":true,"supercede":true},"redirectedFrom":null,"original":4,"error":"none","isActive":true,"valid":true,"ignored":false,"dynamic":false,"isA":false,"target":{"name":"p.q","params":{"pid":"1","qid":"2"}},"treeChanges":{"from":[["",{"#":null}],["a",{}],["a.c",{}]],"to":[["",{"#":null}],["p",{"pid":"1"}],["p.q",{"qid":"2"}]],"retained":[["",{"#":null}]],"exiting":[["a",{}],["a.c",{}]],"entering":[["p",{"pid":"1"}],["p.q",{"qid":"2"}]]}}',
        '#4 router true',
        'reload p.q resolved p.q',
      ],
      globals: {
        current: 'p.q',
        $current: 'p.q',
        params: '{"#":null,"pid":"1","qid":"2","flag":"(undefined)"}',
        transition: 'null',
        lastStartedTransitionId: 4,
        successful: '#4',
        history: '#4',
      },
    },
  },
  {
    label:
      'is(), treeChanges(path), and toString() with a hash and an invalid target',
    events: ['onSuccess', 'onError'],
    async run({ router }, trace) {
      const { stateService, transitionService } = router;
      const first = stateService.transitionTo('a.b', { '#': 'top' });
      const trans = first.transition!;

      trace.log(
        `${trans.toString()} to a.b ${String(trans.is({ to: 'a.b' }))} from a ${String(trans.is({ from: 'a' }))} entering ${JSON.stringify(trans.treeChanges('entering').map(({ state }) => state.name))}`,
        trans,
      );
      await trace.outcome('to a.b', first);

      const invalid = transitionService.create(
        stateService.getCurrentPath(),
        stateService.target('abs'),
      );

      trace.log(
        `${invalid.toString()} is #${trans.$id} ${String(invalid.is(trans))} is itself ${String(invalid.is(invalid))}`,
        invalid,
      );
      await trace.outcome('run abs', invalid.run());
      trace.log(invalid.toString(), invalid);
    },
    expected: {
      events: [
        '#0 Transition#0( \'\'{} -> \'a.b\'{"#":"top"} ) to a.b true from a false entering ["a","a.b"]',
        '#0 onSuccess (root)->a.b',
        'to a.b resolved a.b',
        '#1 Transition#1( \'a.b\'{"#":"top"} -> (X) \'abs\'{} ) is #0 false is itself true',
        '#1 onError a.b->abs INVALID "Cannot transition to abstract state \'abs\'"',
        "run abs rejected ERROR (Error Transition Rejection($id: N type: 4, message: This transition is invalid, detail: Cannot transition to abstract state 'abs'))",
        '#1 Transition#1( \'a.b\'{"#":"top"} -> \'abs\'{} )',
      ],
      globals: {
        current: 'a.b',
        $current: 'a.b',
        params: '{"#":"top"}',
        transition: 'null',
        lastStartedTransitionId: 0,
        successful: '#0',
        history: '#0',
      },
    },
  },
  {
    label: 'redirectTo returning a target or a bare state, and reload errors',
    states: [
      ...STATES,
      { name: 'rt1', url: '/rt1' },
      { name: 'rt2', url: '/rt2', redirectTo: { state: 'a.b' } },
    ],
    events: ['onSuccess', 'onError'],
    async run({ router }, trace) {
      const { stateService } = router;

      const registry = router.stateRegistry;

      registry.get('rt1')!.redirectTo = () =>
        stateService.target('a.c', {}, { custom: { via: 'target' } });

      await trace.outcome('to rt1', stateService.transitionTo('rt1'));
      await trace.outcome('to rt2', stateService.transitionTo('rt2'));

      // SAFETY: 1 stands in for an untyped caller's non-string reload.
      for (const reload of ['nope', { name: 'nope' }, {}, 1 as never])
        try {
          await stateService.transitionTo('a', {}, { reload });
        } catch (error) {
          trace.log(
            `reload ${JSON.stringify(reload)} threw ${trace.describe(error)}`,
          );
        }
    },
    expected: {
      events: [
        '#0 onError (root)->rt1 REDIRECTED a.c {}',
        '#1 onSuccess (root)->a.c',
        'to rt1 resolved a.c',
        '#2 onError a.c->rt2 REDIRECTED a.b {"#":null}',
        '#3 onSuccess a.c->a.b',
        'to rt2 resolved a.b',
        'reload "nope" threw Error No such reload state \'nope\'',
        'reload {"name":"nope"} threw Error No such reload state \'nope\'',
        'reload {} threw Error Invalid reload state object',
        "reload 1 threw Error No such reload state 'undefined'",
      ],
      globals: {
        current: 'a.b',
        $current: 'a.b',
        params: '{"#":null}',
        transition: 'null',
        lastStartedTransitionId: 3,
        successful: '#3',
        history: '#3',
      },
    },
  },
  {
    label: 'invokeLimit and deregister, while a phase runs',
    events: ['onSuccess'],
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      transitionService.onStart({}, (trans) => trace.log('twice', trans), {
        invokeLimit: 2,
      });

      const later = transitionService.onStart({}, (trans) =>
        trace.log('deregistered while queued', trans),
      );

      transitionService.onStart(
        {},
        (trans) => {
          trace.log('deregisters the next one', trans);
          later();
        },
        { priority: 1 },
      );

      const self = transitionService.onFinish({}, (trans) => {
        trace.log('deregisters itself', trans);
        self();
      });

      for (const to of ['a', 'a.b', 'a.c'])
        await trace.outcome(`to ${to}`, stateService.transitionTo(to));
    },
    expected: {
      events: [
        '#0 deregisters the next one',
        '#0 twice',
        '#0 deregisters itself',
        '#0 onSuccess (root)->a',
        'to a resolved a',
        '#1 deregisters the next one',
        '#1 twice',
        '#1 onSuccess a->a.b',
        'to a.b resolved a.b',
        '#2 deregisters the next one',
        '#2 onSuccess a.b->a.c',
        'to a.c resolved a.c',
      ],
      globals: {
        current: 'a.c',
        $current: 'a.c',
        params: '{"#":null}',
        transition: 'null',
        lastStartedTransitionId: 2,
        successful: '#2',
        history: '#2',
      },
    },
  },
  {
    label: 'dispose stops a transition in flight',
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      transitionService.onStart({}, () => ticks(2));
      const pending = stateService.transitionTo('a.b');
      await ticks(1);
      router.dispose();
      await trace.outcome('to a.b', pending);
    },
    expected: {
      events: [
        '#0 onBefore (root)->a.b',
        '#0 onStart (root)->a.b',
        'to a.b rejected ABORTED "UIRouter instance #N has been stopped (disposed)"',
      ],
      globals: {
        current: '(root)',
        $current: '',
        params: '{}',
        transition: 'null',
        lastStartedTransitionId: 0,
        successful: 'undefined',
        history: 'undefined',
      },
    },
  },
  {
    label:
      'with no RUN hook, a newer transition still supersedes one in flight',
    events: ['onSuccess', 'onError'],
    async run({ router }, trace) {
      const { stateService } = router;
      const first = stateService.transitionTo('a.b');
      const second = stateService.transitionTo('a.c');
      await trace.outcome('to a.b', first);
      await trace.outcome('to a.c', second);
    },
    expected: {
      events: [
        '#1 onSuccess (root)->a.c',
        '#0 onError (root)->a.b SUPERSEDED by #1',
        'defaultErrorHandler SUPERSEDED by #1',
        'to a.b rejected SUPERSEDED by #1',
        'to a.c resolved a.c',
      ],
      globals: {
        current: 'a.c',
        $current: 'a.c',
        params: '{"#":null}',
        transition: 'null',
        lastStartedTransitionId: 1,
        successful: '#1',
        history: '#1',
      },
    },
  },
  {
    label:
      'with no hooks at all, abort() right after transitionTo() still aborts',
    events: [],
    async run({ router }, trace) {
      const pending = router.stateService.transitionTo('a.b');
      pending.transition!.abort();
      await trace.outcome('to a.b', pending);
    },
    expected: {
      events: ['to a.b rejected ABORTED'],
      globals: {
        current: '(root)',
        $current: '',
        params: '{}',
        transition: 'null',
        lastStartedTransitionId: 0,
        successful: 'undefined',
        history: '#0',
      },
    },
  },
  {
    label:
      'dispose right after transitionTo, with a service RUN hook registered',
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      transitionService.onStart({}, () => trace.log('user onStart ran'));
      const pending = stateService.transitionTo('a.b');
      router.dispose();
      await trace.outcome('to a.b', pending);
    },
    expected: {
      events: [
        '#0 onBefore (root)->a.b',
        'to a.b rejected ABORTED "UIRouter instance #N has been stopped (disposed)"',
      ],
      globals: {
        current: '(root)',
        $current: '',
        params: '{}',
        transition: 'null',
        lastStartedTransitionId: 0,
        successful: 'undefined',
        history: 'undefined',
      },
    },
  },
  {
    label: 'dispose from an onCreate hook, before the globals hook',
    async run({ router }, trace) {
      router.transitionService.onCreate({}, () => router.dispose(), {
        priority: 1,
      });
      await trace.outcome('to a.b', router.stateService.transitionTo('a.b'));
    },
    expected: {
      events: [
        'to a.b rejected ABORTED "UIRouter instance #N has been stopped (disposed)"',
      ],
      globals: {
        current: '(root)',
        $current: '',
        params: '{}',
        transition: 'null',
        lastStartedTransitionId: -1,
        successful: 'undefined',
        history: 'undefined',
      },
    },
  },
  {
    label: 'create() before dispose(), run() after',
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      const trans = transitionService.create(
        stateService.getCurrentPath(),
        stateService.target('a.b'),
      );

      router.dispose();
      await trace.outcome('run', trans.run());
    },
    expected: {
      events: [
        'run rejected ABORTED "UIRouter instance #N has been stopped (disposed)"',
      ],
      globals: {
        current: '(root)',
        $current: '',
        params: '{}',
        transition: 'null',
        lastStartedTransitionId: -1,
        successful: 'undefined',
        history: 'undefined',
      },
    },
  },
  {
    label:
      'dispose once the RUN hooks are done lets the transition resolve, without updating the globals',
    events: [],
    async run({ router }, trace) {
      const pending = router.stateService.transitionTo('a.b');
      await ticks(1);
      router.dispose();
      await trace.outcome('to a.b', pending);
    },
    expected: {
      events: ['to a.b resolved a.b'],
      globals: {
        current: '(root)',
        $current: '',
        params: '{}',
        transition: 'null',
        lastStartedTransitionId: 0,
        successful: 'undefined',
        history: 'undefined',
      },
    },
  },
  {
    // Fuzz seeds 31395702 and 77799528: dispose lands after the last BEFORE hook, then runs again.
    label:
      'a second dispose() keeps the globals and the error handler, as core does',
    events: [],
    async run({ router }, trace) {
      router.transitionService.onBefore(
        {},
        () => {
          void ticks(2).then(() => router.dispose());

          return Promise.resolve();
        },
        { priority: -20000 },
      );

      await trace.outcome('to a.b', router.stateService.transitionTo('a.b'));
      await drain();

      router.stateService.defaultErrorHandler((failure) =>
        trace.log(`handled ${String(failure)}`),
      );
      router.dispose();

      // SAFETY: both engines' getter returns the handler just set.
      const handler = router.stateService.defaultErrorHandler() as (
        failure: string,
      ) => void;

      handler('after the second dispose');
    },
    expected: {
      events: [
        'to a.b rejected ABORTED "UIRouter instance #N has been stopped (disposed)"',
        'handled after the second dispose',
      ],
      globals: {
        current: '(root)',
        $current: '',
        params: '{}',
        transition: 'null',
        lastStartedTransitionId: 0,
        successful: 'undefined',
        history: '#0',
      },
    },
  },
  ...[null, undefined].map((criteria): PipelineCase => ({
    label: `every hook registered with ${criteria} criteria runs for every transition`,
    events: [],
    async run({ router }, trace) {
      const { stateService, transitionService } = router;

      const registerAll = (hooks: PipelineHooks, owner: string) => {
        for (const event of ALL_EVENTS)
          // SAFETY: core matches every transition on nullish criteria, though its type omits them.
          hooks[event](criteria as never, (trans, state) =>
            trace.log(
              [owner, event, ...(state ? names([state]) : [])].join(' '),
              trans,
            ),
          );
      };

      registerAll(transitionService, 'service');

      // SAFETY: as above.
      transitionService.onCreate(criteria as never, (trans) => {
        trace.log('service onCreate', trans);
        registerAll(trans, 'own');
      });

      transitionService.onFinish({ to: 'd' }, () => false, { priority: -1 });

      await trace.outcome('to a', stateService.transitionTo('a'));
      await trace.outcome('to a.b', stateService.transitionTo('a.b'));
      await trace.outcome('to d', stateService.transitionTo('d', { id: '1' }));
    },
    expected: {
      events: [
        '#0 service onCreate',
        '#0 own onBefore',
        '#0 service onBefore',
        '#0 own onStart',
        '#0 service onStart',
        '#0 own onRetain (root)',
        '#0 service onRetain (root)',
        '#0 own onEnter a',
        '#0 service onEnter a',
        '#0 own onFinish',
        '#0 service onFinish',
        '#0 own onSuccess',
        '#0 service onSuccess',
        'to a resolved a',
        '#1 service onCreate',
        '#1 own onBefore',
        '#1 service onBefore',
        '#1 own onStart',
        '#1 service onStart',
        '#1 own onRetain (root)',
        '#1 service onRetain (root)',
        '#1 own onRetain a',
        '#1 service onRetain a',
        '#1 own onEnter a.b',
        '#1 service onEnter a.b',
        '#1 own onFinish',
        '#1 service onFinish',
        '#1 own onSuccess',
        '#1 service onSuccess',
        'to a.b resolved a.b',
        '#2 service onCreate',
        '#2 own onBefore',
        '#2 service onBefore',
        '#2 own onStart',
        '#2 service onStart',
        '#2 own onExit a.b',
        '#2 service onExit a.b',
        '#2 own onExit a',
        '#2 service onExit a',
        '#2 own onRetain (root)',
        '#2 service onRetain (root)',
        '#2 own onEnter d',
        '#2 service onEnter d',
        '#2 own onFinish',
        '#2 service onFinish',
        '#2 own onError',
        '#2 service onError',
        'to d rejected ABORTED "Hook aborted transition"',
      ],
      globals: {
        current: 'a.b',
        $current: 'a.b',
        params: '{"#":null}',
        transition: 'null',
        lastStartedTransitionId: 2,
        successful: '#1',
        history: '#2',
      },
    },
  })),
];

describe('transition pipeline: differential oracle (#2636 R2b)', () => {
  for (const engine of ENGINES) {
    describe(engine.name, () => {
      for (const { label, states = STATES, events, run, expected } of cases) {
        it(label, gate(engine, ['pipeline']), async () => {
          const kit = pipelineOf(engine);

          for (const state of states)
            kit.router.stateRegistry.register({ ...state });

          const trace = recordPipeline(kit, { events });
          await run(kit, trace);
          await drain();

          assert.deepEqual(
            { events: trace.events, globals: trace.globals() },
            expected,
          );
        });
      }
    });
  }
});

interface StockCase {
  label: string;
  /** Starts the transitions whose outcomes are compared, in order. */
  run(router: PipelineRouter): Promise<unknown>[];
}

// With every built-in on and core's own dispose, stock core always has a
// RUN hook to notice an abort, a newer transition or a disposed router.
const STOCK_CASES: StockCase[] = [
  {
    label: 'back-to-back transitions with no user hooks',
    run: ({ stateService }) => [
      stateService.transitionTo('a.b'),
      stateService.transitionTo('a.c'),
    ],
  },
  {
    label: 'abort() right after transitionTo()',
    run: ({ stateService }) => {
      const pending = stateService.transitionTo('a.b');
      pending.transition!.abort();

      return [pending];
    },
  },
  {
    label: 'an async onStart false for a newer transition',
    run: ({ stateService, transitionService }) => {
      transitionService.onStart({ to: 'a.c' }, async () => {
        await ticks(1);

        return false;
      });

      return [
        stateService.transitionTo('a.b'),
        stateService.transitionTo('a.c'),
      ];
    },
  },
  {
    label: 'dispose() right after transitionTo(), with a user onStart hook',
    run: (router) => {
      router.transitionService.onStart({}, () => undefined);
      const pending = router.stateService.transitionTo('a.b');
      router.dispose();

      return [pending];
    },
  },
  {
    label: 'create() before dispose(), run() after',
    run: (router) => {
      const { stateService, transitionService } = router;

      const trans = transitionService.create(
        stateService.getCurrentPath(),
        stateService.target('a.b'),
      );

      router.dispose();

      return [trans.run()];
    },
  },
];

const outcomeOf = async (kit: PipelineKit, run: StockCase['run']) => {
  const { router } = kit;

  for (const state of STATES) router.stateRegistry.register({ ...state });

  const trace = recordPipeline(kit, { events: [] });

  for (const [index, promise] of run(router).entries())
    await trace.outcome(`#${index}`, promise);

  await drain();

  return {
    settled: trace.events.filter((line) => line.startsWith('#')),
    current: router.globals.current.name,
  };
};

describe('transition pipeline: outcomes against stock core (#2636 R2b)', () => {
  for (const engine of ENGINES)
    describe(engine.name, () => {
      for (const { label, run } of STOCK_CASES)
        it(label, gate(engine, ['pipeline']), async () => {
          assert.deepEqual(
            await outcomeOf(pipelineOf(engine), run),
            await outcomeOf(stockPipeline(), run),
          );
        });
    });
});
