import { Schema } from 'effect';
import { UiSchema } from 'effect/ui';
import type { TypedRouteSnapshot } from 'ui-router-effect';

import { PackageSchema } from './ledger.ts';
import { read } from './router.ts';
import { RecordedVersionSchema } from './sources.ts';

/** What the screen draws for a settled route: plain data, so it can sit in the component's Model. */
export const Page = UiSchema.TaggedEnum({
  Packages: { packages: Schema.Array(PackageSchema) },
  Package: { entry: PackageSchema },
  Release: { release: RecordedVersionSchema },
});

export type Page = typeof Page.Type;

/** The page for a settled route, or `null` before the first one. */
export const settledPage = (route: TypedRouteSnapshot): Page | null => {
  if (!route.transition) return null;

  const injector = route.transition.injector();

  if (route.includes('packages.package.release')) {
    return Page.Release({ release: read(injector, 'release') });
  }

  if (route.includes('packages.package')) {
    return Page.Package({ entry: read(injector, 'package') });
  }

  return Page.Packages({ packages: read(injector, 'packages') });
};
