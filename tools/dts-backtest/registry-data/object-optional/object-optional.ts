import type {} from '../states.js';
import type { NarrowsTo, ReadsAs } from '../reads.js';

declare global {
  interface UIRouterAppTypes {
    data?: { title?: string };
  }
}

export const reads: ReadsAs<{ title?: string }> = [true, true];

export const narrows: NarrowsTo<{ title?: string }> = true;
