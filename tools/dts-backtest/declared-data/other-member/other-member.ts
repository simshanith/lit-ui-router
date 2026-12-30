import type { AllTrue, ReadsAs } from '../reads.js';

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
  true,
  true,
  true,
  true,
] satisfies AllTrue;
