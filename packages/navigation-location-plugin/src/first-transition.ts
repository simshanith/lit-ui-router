/** A transition's redirect link, as both `@uirouter/core` and `ui-router-runtime` declare it. */
export interface RedirectLink {
  redirectedFrom(): RedirectLink | null | undefined;
}

/**
 * The first transition of a redirect chain: core's `originalTransition()`,
 * which `ui-router-runtime` keeps on `./compat` only.
 *
 * @internal
 */
export const firstTransition = <T extends RedirectLink>(transition: T): T => {
  let first: RedirectLink = transition;

  for (let from = first.redirectedFrom(); from; from = from.redirectedFrom())
    first = from;

  // SAFETY: each redirectedFrom() link is a transition of the same router, so of T.
  return first as T;
};
