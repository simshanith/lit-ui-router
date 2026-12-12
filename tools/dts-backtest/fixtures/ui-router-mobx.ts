import { reaction, type IReactionDisposer } from 'mobx';
import { UIRouter, type RawParams, type Transition } from '@uirouter/core';
import {
  UIRouter as RuntimeRouter,
  type Transition as RuntimeTransition,
} from 'ui-router-runtime';
import { RouterStore, type StatusTransition } from 'ui-router-mobx';

const router = new UIRouter();

const store = RouterStore.for(router);

export const widenedStore: RouterStore = store;

export const inAdmin: boolean = store.includes('admin.**', { id: '1' });

export const params: RawParams = store.params;

export const transition: Transition | undefined = store.transition;

export const structuralTransition: StatusTransition | undefined =
  widenedStore.transition;

const detach: () => void = new RouterStore().attach(router);

const runtimeStore = RouterStore.for(new RuntimeRouter());

export const runtimeTransition: RuntimeTransition | undefined =
  runtimeStore.transition;

export const dispose: IReactionDisposer = reaction(
  () => store.current?.name,
  () => detach(),
);
