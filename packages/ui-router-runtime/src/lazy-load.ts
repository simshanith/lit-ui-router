/**
 * The lazy load plugin: core's future states (`name.**`), states' `lazyLoad`
 * and `stateService.lazyLoad()`, opt-in so headless bundles hold none of them.
 *
 * @module lazy-load
 */

export { lazyLoadPlugin } from './future-states.ts';

export type { LazyLoadResult } from './state-tree.ts';
