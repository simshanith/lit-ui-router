import type { RejectType as CoreRejectType } from '@uirouter/core';
import type * as RejectType from '../transition-reject-type.ts';

// Each name with its number as text, so core's enum members compare by value.
type Entries<T> = {
  [K in keyof T]: `${K & string}=${T[K] & number}`;
}[keyof T];

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

export const mirrorsCore: Equal<
  Entries<typeof RejectType>,
  Entries<typeof CoreRejectType>
> = true;
