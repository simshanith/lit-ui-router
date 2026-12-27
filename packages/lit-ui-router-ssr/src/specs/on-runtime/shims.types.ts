// A shim may leave out what no spec imports, but exports nothing the entry it stands in for lacks: a spec would then type-check on one router and fail to load on the other.
import type * as coreEntry from '@uirouter/core';
import type * as uiRouterServerLocation from 'ui-router-server/location';

import type * as core from './core.ts';
import type * as pure from './lit-ui-router-pure.ts';
import type * as root from './lit-ui-router.ts';
import type * as serverLocation from './server-location.ts';
import type {} from './ui-router.register.ts';

/** The names `Shim` exports that `Entry` does not. */
type Extra<Shim, Entry> = Exclude<keyof Shim, keyof Entry>;

type None<Names extends never> = Names;

export type Checks = [
  None<Extra<typeof core, typeof coreEntry>>,
  None<Extra<typeof pure, typeof import('lit-ui-router/pure')>>,
  None<Extra<typeof root, typeof import('lit-ui-router')>>,
  None<Extra<typeof serverLocation, typeof uiRouterServerLocation>>,
];
