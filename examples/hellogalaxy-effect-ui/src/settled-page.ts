import type { UIRouter } from '@uirouter/core';
import { Schema } from 'effect';
import type { TypedRouteSnapshot } from 'ui-router-effect';

import { Catalog, OpenStar } from './router.ts';
import { readResolve, settledInjector } from './service-resolve.ts';
import { Star } from './stars.ts';

/** What the page draws for a settled route: plain data, so it can sit in the component's Model. */
export const SettledPage = Schema.Struct({
  listHref: Schema.String,
  stars: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      name: Schema.String,
      href: Schema.String,
    }),
  ),
  open: Schema.NullOr(Schema.Struct({ star: Star, fact: Schema.String })),
});

export type SettledPage = typeof SettledPage.Type;

/** The page for a settled route, or `null` before the first one. */
export const settledPage = (
  router: UIRouter,
  route: TypedRouteSnapshot,
): SettledPage | null => {
  if (!route.transition || !route.includes('stars')) return null;

  const injector = settledInjector(route.transition);

  return {
    listHref: router.stateService.href('stars'),
    stars: readResolve(injector, Catalog).map(({ id, name }) => ({
      id,
      name,
      href: router.stateService.href('stars.star', { starId: id }),
    })),
    open: route.includes('stars.star') ? readResolve(injector, OpenStar) : null,
  };
};
