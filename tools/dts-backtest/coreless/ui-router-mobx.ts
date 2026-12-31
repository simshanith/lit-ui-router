import { reaction, type IReactionDisposer } from 'mobx';
import { UIRouter, type Rejection, type Transition } from 'ui-router-runtime';
import {
  RouterStore,
  type RouterStoreRouter,
  type RouterTransition,
} from 'ui-router-mobx';

const router = new UIRouter();

export const storeRouter: RouterStoreRouter = router;

const store = RouterStore.for(router);

export const widenedStore: RouterStore = store;

// Typed by the router: the runtime's own Transition and Rejection.
export const transition: Transition | undefined = store.transition;

export const pending: Transition | undefined = store.pending;

export const error: Rejection | undefined = store.error;

export const structuralTransition: RouterTransition | undefined =
  widenedStore.transition;

export const inAdmin: boolean = store.includes('admin.**', { id: '1' });

const detach: () => void = new RouterStore().attach(router);

export const dispose: IReactionDisposer = reaction(
  () => store.current?.name,
  () => detach(),
);
