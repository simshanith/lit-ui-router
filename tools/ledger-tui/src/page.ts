import { LedgerVersionSchema } from '@tools/release-ledger';
import { Schema } from 'effect';
import { UiSchema } from 'effect/ui';
import type { TypedRouteSnapshot } from 'ui-router-effect';

import { distTagsOf, latestReleases } from './ledger.ts';
import { read, settledInjector } from './router.ts';

/** What the screen draws for a settled route: plain data, so it can sit in the component's Model. */
export const Page = UiSchema.TaggedEnum({
  Packages: { latest: Schema.Array(LedgerVersionSchema) },
  Package: {
    name: Schema.String,
    releases: Schema.Array(LedgerVersionSchema),
  },
  Release: {
    release: LedgerVersionSchema,
    distTags: Schema.Array(Schema.String),
  },
});

export type Page = typeof Page.Type;

/** The page for a settled route, or `null` before the first one. */
export const settledPage = (route: TypedRouteSnapshot): Page | null => {
  if (!route.transition) return null;

  const injector = settledInjector(route.transition);

  if (route.includes('packages.package.release')) {
    const release = read(injector, 'release');

    return Page.Release({
      release,
      distTags: distTagsOf(read(injector, 'snapshot'), release),
    });
  }

  if (route.includes('packages.package')) {
    return Page.Package({
      name: String(route.params.name),
      releases: read(injector, 'releases'),
    });
  }

  return Page.Packages({ latest: latestReleases(read(injector, 'snapshot')) });
};
