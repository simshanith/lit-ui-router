/**
 * Types `ui-router-effect`'s route snapshot from the registry: an app imports
 * it once, `import type {} from 'ui-router-registry/effect'`. It emits
 * nothing.
 *
 * A `transition` member the app adds to `RouteTypes` types the transition of
 * every registry snapshot, narrowed or not, in place of core's `Transition`:
 *
 * ```ts
 * import type { Transition } from 'ui-router-runtime';
 *
 * declare module 'ui-router-effect' {
 *   interface RouteTypes {
 *     transition: Transition;
 *   }
 * }
 * ```
 *
 * @module
 */
// tsc reports TS2664 on the augmentation unless the module is imported here. One JSDoc line over a one-line import:
// the emitted declarations keep both, and an app without ui-router-effect needs them there.
// oxlint-disable-next-line typescript/ban-ts-comment -- an optional peer, and @ts-expect-error fails where it is installed
/** @ts-ignore -- `ui-router-effect` is an optional peer */
import type { RouteTypes } from 'ui-router-effect';

// The root, not ./registry.js: an app's `declare module 'ui-router-registry'` needs it loaded.
import type { RegisteredRouteTypes } from './index.js';

// An unresolved import is `any`, the only type here keyed by every symbol, and declares nothing.
type AppTransition = [symbol] extends [keyof RouteTypes]
  ? never
  : RouteTypes extends {
        /** The type an app declares for its router's transition. */
        transition: infer T;
      }
    ? T
    : never;

// Where it is declared: an app augments the root, and one interface augmented through both can lose members.
declare module './registry.js' {
  interface DeclaredTransitions {
    effect: AppTransition;
  }
}

declare module 'ui-router-effect' {
  interface RouteTypes {
    snapshot: RegisteredRouteTypes['snapshot'];
  }
}
