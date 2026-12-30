import type { UIRouter } from 'ui-router-runtime';

import type { AllTrue, CompanionRouter, ReadsAs } from '../reads.js';

declare global {
  interface UIRouterAppTypes {
    // oxlint-disable-next-line typescript/no-explicit-any -- an app that opts out of typed state data
    data?: any;
  }
}

// oxlint-disable-next-line typescript/no-explicit-any -- what the slot reads as
export const reads: ReadsAs<any> = [
  true,
  true,
  true,
  true,
  true,
] satisfies AllTrue;

export const accepts = (router: UIRouter): CompanionRouter => router;
