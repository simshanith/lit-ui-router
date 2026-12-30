import type { UIRouter } from 'ui-router-runtime';

import type { AllTrue, CompanionRouter, ReadsAs } from '../reads.js';

declare global {
  interface UIRouterAppTypes {
    other: string;
  }
}

export const reads: ReadsAs<unknown> = [
  true,
  true,
  true,
  true,
  true,
] satisfies AllTrue;

export const accepts = (router: UIRouter): CompanionRouter => router;
