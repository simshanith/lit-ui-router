import type { HeadlessRouter } from './headless-router.ts';

/** Gives `resolve` what each headless entry's `onceSettled` resolves with. */
export const settleWith = (
  router: Pick<HeadlessRouter, 'transitionService'>,
  resolve: (settled: boolean) => void,
): void => {
  router.transitionService.onSuccess({}, () => resolve(true));
  router.transitionService.onError({}, (transition) => {
    if (!transition.error()?.redirected) resolve(false);
  });
};
