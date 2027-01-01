import { type Transition, type UIRouter } from '@uirouter/core';
import { Effect, SubscriptionRef } from 'effect';
import {
  routeRef,
  type ResolveTransition,
  type RouterTransition,
} from 'ui-router-effect';

interface HomeRoute {
  readonly page: 'home';
  readonly transition: RouterTransition | undefined;
}

interface InboxRoute {
  readonly page: 'inbox';
  readonly folder: string;
  readonly transition: RouterTransition | undefined;
}

declare module 'ui-router-effect' {
  interface RouteTypes {
    snapshot: HomeRoute | InboxRoute;
    transition: ResolveTransition;
  }
}

declare const router: UIRouter;

const route = Effect.runSync(SubscriptionRef.get(routeRef(router)));

// A union stays discriminated.
export const folder = route.page === 'inbox' ? route.folder : undefined;

// @ts-expect-error -- not every page has a folder
export const unnarrowed: keyof typeof route = 'folder';

export const messages = route.transition?.injector().get<string[]>('messages');

type Members = keyof NonNullable<(typeof route)['transition']>;

// @ts-expect-error -- the structural transition has none of core's own members
export const coreOnly: Members = 'entering';

// Core's Transition fits what ResolveTransition asks of it.
export const fits = (transition: Transition): ResolveTransition => transition;
