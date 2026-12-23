/**
 * The navigation location's `precommit` option: `navigationPrecommit`, to
 * pass to `navigationLocationPlugin` or `hashNavigationLocationPlugin`, so a
 * navigation the router rejects is cancelled before its url commits.
 *
 * @module location/navigation-precommit
 */

export { navigationPrecommit } from './navigation-precommit.ts';

export type {
  BrowserNavigationPrecommitController,
  NavigationPrecommit,
  NavigationPrecommitHooks,
} from './navigation-location.ts';
