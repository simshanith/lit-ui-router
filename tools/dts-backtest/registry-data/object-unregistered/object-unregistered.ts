import type { ReadsAs } from '../reads.js';

declare global {
  interface UIRouterAppTypes {
    data: { title?: string };
  }
}

export const reads: ReadsAs<{ title?: string }> = [true, true];
