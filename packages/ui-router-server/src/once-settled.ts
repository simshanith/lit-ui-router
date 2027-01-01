import type { HeadlessRouter } from './headless-router.ts';

/** Each headless entry's `onceSettled`, which types the router as its own. */
export const whenSettled = (
  router: Pick<HeadlessRouter, 'transitionService'>,
): Promise<boolean> =>
  new Promise((resolve) => {
    router.transitionService.onSuccess({}, () => resolve(true));
    router.transitionService.onError({}, (transition) => {
      if (!transition.error()?.redirected) resolve(false);
    });
  });
