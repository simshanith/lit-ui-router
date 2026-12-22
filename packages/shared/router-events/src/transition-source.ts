import type { Source } from './event-schema.ts';
import type { RouterTransitionOptions } from './observable-router.ts';

// `source` is @internal in core 6.1.2 and is the only way to tell a URL sync from a go().
export const sourceOf = (options: RouterTransitionOptions): Source =>
  options.source ?? 'unknown';
