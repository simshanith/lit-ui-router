// Ported from @uirouter/core 6.1.2 (MIT, Copyright (c) 2013-2015 The AngularUI Team, Karsten Sperling) — test/lazyLoadSpec.ts, https://github.com/ui-router/core
import type { StateDeclaration } from '@uirouter/core';

import { names } from './core-spec-engine.ts';
import type { CoreSpec } from './core-spec-engine.ts';
import { settle } from './engine-router.ts';

// What the runtime leaves out so far: future states and lazyLoad, and trace.

const future = (...states: StateDeclaration[]): StateDeclaration => ({
  name: 'A.**',
  url: '/a',
  lazyLoad: () =>
    Promise.resolve({ states: states.map((state) => ({ ...state })) }),
});

const LAZY_A = { name: 'A', url: '/a/:id', params: { id: 'default' } };

const lazyLoad: CoreSpec = {
  spec: 'lazyLoadSpec',
  cases: [
    {
      label:
        'future state registry should register future states, and get them by name and wildcard',
      run({ stateRegistry }, trace) {
        const state = stateRegistry.register({ name: 'future.**' });
        const { matcher } = stateRegistry;

        for (const name of ['future', 'future.**', 'future.a.b', 'futurX'])
          trace.log(name, matcher.find(name) === state);
      },
      expected: [
        'future true',
        'future.** true',
        'future.a.b true',
        'futurX false',
      ],
      diverges: {
        why: '#2840',
        trace: [`threw "Error: Future state 'future.**' is not supported yet"`],
      },
    },
    {
      label:
        'future state registry should replace a future state when a normal state of the same name is registered',
      run({ stateRegistry }, trace) {
        stateRegistry.register({ name: 'future.**' });
        stateRegistry.register({ name: 'future', url: '/future' });
        trace.log('states', names(stateRegistry.get()));
      },
      expected: ['states "(root) future"'],
      diverges: {
        why: '#2840',
        trace: [`threw "Error: Future state 'future.**' is not supported yet"`],
      },
    },
    {
      label:
        'future state url matcher should match the future state for any urls that start with the url prefix',
      run({ stateRegistry, urlService }, trace) {
        stateRegistry.register({ name: 'future.**', url: '/future' });

        for (const path of ['/future', '/futurex', '/future/foo', '/futur'])
          trace.log(path, urlService.match({ path })?.rule.type);
      },
      expected: [
        '/future "STATE"',
        '/futurex "STATE"',
        '/future/foo "STATE"',
        '/futur undefined',
      ],
      diverges: {
        why: '#2840',
        trace: [`threw "Error: Future state 'future.**' is not supported yet"`],
      },
    },
    {
      label:
        'future state which returns a successful promise should deregister the placeholder and retry the original $state.go()',
      async run({ stateRegistry, stateService }, trace) {
        stateRegistry.register(future(LAZY_A, { name: 'A.B', url: '/b' }));
        await trace.outcome('go', stateService.go('A.B', { id: 'abc' }));
        trace.log('states', names(stateRegistry.get()));
        trace.where();
      },
      expected: [
        'go resolved "A.B"',
        'states "(root) A A.B"',
        'at A.B {"#":null,"id":"abc"} /a/abc/b',
      ],
      diverges: {
        why: '#2840',
        trace: [`threw "Error: Future state 'A.**' is not supported yet"`],
      },
    },
    {
      label:
        'future state which returns a successful promise triggered by a URL sync should re-parse the URL to activate the lazy loaded state',
      async run({ stateRegistry, urlService }, trace) {
        stateRegistry.register(future(LAZY_A));
        urlService.url('/a/def');
        urlService.sync();
        await settle();
        trace.where();
      },
      expected: ['at A {"#":null,"id":"def"} /a/def'],
      diverges: {
        why: '#2840',
        trace: [`threw "Error: Future state 'A.**' is not supported yet"`],
      },
    },
    {
      label:
        'future state that return a rejected promise should not remove the placeholder',
      async run({ stateRegistry, stateService }, trace) {
        stateRegistry.register({
          name: 'A.**',
          lazyLoad: () => Promise.reject(new Error('nope')),
        });
        await trace.outcome('go', stateService.go('A'));
        trace.log('states', names(stateRegistry.get()));
      },
      expected: [
        'defaultErrorHandler ERROR',
        'go rejected ERROR',
        'states "(root) A.**"',
      ],
      diverges: {
        why: '#2840',
        trace: [`threw "Error: Future state 'A.**' is not supported yet"`],
      },
    },
    {
      label:
        'future state imperative StateService.lazyLoad api should resolve to the lazyLoad result',
      states: [{ name: 'll', lazyLoad: () => Promise.resolve({ states: [] }) }],
      async run({ stateService }, trace) {
        trace.log('result', await stateService.lazyLoad('ll'));
        trace.log('lazyLoad', stateService.get('ll').lazyLoad);
      },
      expected: ['result {"states":[]}', 'lazyLoad undefined'],
      diverges: {
        why: '#2840',
        trace: ['threw "Error: stateService.lazyLoad is not a function"'],
      },
    },
    {
      label: 'a regular state runs its lazyLoad before it is entered',
      states: [{ name: 'home' }],
      async run({ stateRegistry, stateService }, trace) {
        stateRegistry.register({
          name: 'll',
          lazyLoad: () => {
            trace.log('loading');

            return Promise.resolve({});
          },
        });
        await trace.outcome('go', stateService.go('ll'));
      },
      expected: ['loading', 'go resolved "ll"'],
      diverges: { why: '#2840', trace: ['go resolved "ll"'] },
    },
  ],
};

const traceSpec: CoreSpec = {
  spec: 'trace (common/trace.ts)',
  cases: [
    {
      label: 'router.trace enables and disables categories',
      run({ trace: tracer }, trace) {
        trace.attempt('enabled', () => {
          tracer.enable('TRANSITION');
          const enabled = tracer.enabled('TRANSITION');
          tracer.disable('TRANSITION');

          return [enabled, tracer.enabled('TRANSITION')];
        });
      },
      expected: ['enabled [true,false]'],
      diverges: {
        why: '#2836',
        trace: [
          "enabled threw Error Cannot read properties of undefined (reading 'enable')",
        ],
      },
    },
  ],
};

export const unsupportedSpecs: readonly CoreSpec[] = [lazyLoad, traceSpec];
