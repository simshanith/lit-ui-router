import type {} from '../states.js';
import type { NarrowsTo, ReadsAs, Untyped } from '../reads.js';

declare global {
  interface UIRouterAppTypes {
    other: string;
  }
}

export const reads: ReadsAs<Untyped> = [true, true];

export const narrows: NarrowsTo<Untyped> = true;
