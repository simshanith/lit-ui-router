import type { StateDeclaration as CoreStateDeclaration } from '@uirouter/core';

import { TargetState, UIRouter } from '../src/index.ts';
import type { StateDeclaration, Transition } from '../src/index.ts';

// Pure type-level: the `.types.ts` name keeps it out of the test glob; the compile is the assertion.

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

type Field<K extends keyof StateDeclaration & keyof CoreStateDeclaration> = [
  Equal<StateDeclaration[K], CoreStateDeclaration[K]>,
];

// The fields that name no router class take core's types as they are.
export const coreFields: [
  ...Field<'params'>,
  ...Field<'dynamic'>,
  ...Field<'reloadOnSearch'>,
] = [true, true, true];

const router = new UIRouter();

const hook = (transition: Transition, state: StateDeclaration): void => {
  void transition.to();
  void state.name;
};

// Every field the runtime implements registers without a cast.
router.stateRegistry.register({
  name: 'every',
  url: '/every/:id?q',
  params: { id: { type: 'int', value: 1, dynamic: true }, q: 'x' },
  dynamic: true,
  reloadOnSearch: false,
  redirectTo: 'other',
  onEnter: hook,
  onExit: hook,
  onRetain: hook,
});

export const redirects: StateDeclaration['redirectTo'][] = [
  'other',
  { state: 'other', params: { id: 1 } },
  (transition) => transition.router.stateService.target('other'),
  async () => Promise.resolve(undefined),
  () => new TargetState(router.stateRegistry, 'other'),
];
