import type { UIRouter } from '@uirouter/core';
import { Schema } from 'effect';
import { UiSchema } from 'effect/ui';
import type { TypedRouteSnapshot } from 'ui-router-effect';

import { Catalog, OpenStar } from './router.ts';
import { readResolve, settledInjector } from './service-resolve.ts';
import { Star } from './stars.ts';

/** What the page draws for a settled route: plain data, so it can sit in the component's Model. */
export const SettledPage = UiSchema.TaggedEnum({
  Stars: {
    stars: Schema.Array(Schema.Struct({ star: Star, href: Schema.String })),
    open: Schema.NullOr(Star),
  },
  Astronaut: {},
});

export type SettledPage = typeof SettledPage.Type;

/** The page for a settled route, or `null` before the first one. */
export const settledPage = (
  router: UIRouter,
  route: TypedRouteSnapshot,
): SettledPage | null => {
  if (route.includes('galaxy.astronaut')) return SettledPage.Astronaut();

  if (!route.transition || !route.includes('galaxy.stars')) return null;

  const injector = settledInjector(route.transition);

  return SettledPage.Stars({
    stars: readResolve(injector, Catalog).map((star) => ({
      star,
      href: router.stateService.href('galaxy.stars.star', { starId: star.id }),
    })),
    open: route.includes('galaxy.stars.star')
      ? readResolve(injector, OpenStar)
      : null,
  });
};
