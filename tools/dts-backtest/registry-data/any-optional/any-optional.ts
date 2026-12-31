import type {} from '../states.js';
import type { NarrowsTo, ReadsAs, Untyped } from '../reads.js';

declare global {
  interface UIRouterAppTypes {
    // oxlint-disable-next-line typescript/no-explicit-any -- an app that opts out of typed state data
    data?: any;
  }
}

export const reads: ReadsAs<Untyped> = [true, true];

export const narrows: NarrowsTo<Untyped> = true;
