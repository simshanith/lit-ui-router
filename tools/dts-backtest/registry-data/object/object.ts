import type { TypedRouteSnapshot } from 'ui-router-registry';

import type {} from '../states.js';
import type { NarrowsTo, ReadsAs } from '../reads.js';

declare global {
  interface UIRouterAppTypes {
    data: { title?: string };
  }
}

export const reads: ReadsAs<{ title?: string }> = [true, true];

export const narrows: NarrowsTo<{ title?: string }> = true;

export const title = (snapshot: TypedRouteSnapshot): string | undefined =>
  snapshot.current?.data?.title;

type Data = NonNullable<NonNullable<TypedRouteSnapshot['current']>['data']>;

// @ts-expect-error a member the app's type doesn't declare
export type Misspelled = Data['titel'];
