// Which redirect verdicts a simulate mount's setup hooks decided; dependency-free, so the root entry can carry a mark through the `//` collapse.

import { sharedWeakMap } from './delegate-registry.ts';
import type { Verdict } from './server-router.ts';

// They vary by request, so prerender refuses them.
const guarded = sharedWeakMap<Verdict, true>('ui-router-server/guarded');

/**
 * Marks a verdict a setup hook decided.
 *
 * @internal
 */
export const markGuarded = <V extends Verdict>(verdict: V): V => {
  guarded.set(verdict, true);

  return verdict;
};

/**
 * Whether a setup hook decided a verdict, which varies by request.
 *
 * @internal
 */
export const isGuardedVerdict = (verdict: Verdict): boolean =>
  guarded.has(verdict);
