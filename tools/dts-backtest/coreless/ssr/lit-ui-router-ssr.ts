import 'lit-ui-router-ssr/register';
import {
  countRetained,
  stampServed,
  type RetainedCount,
  type ServedStamp,
} from 'lit-ui-router-ssr/testing';
import { UIRouterLit } from 'lit-ui-router/runtime/pure';

import type { Same } from '../same.js';

// The lit-ui-router-ssr entries a runtime app can load with no @uirouter/core and `skipLibCheck` off.
export const router: UIRouterLit = new UIRouterLit();

const stamp = stampServed(document.body);

export const stamped: Same<typeof stamp, ServedStamp> = true;

export const counted: Same<
  ReturnType<typeof countRetained>,
  RetainedCount
> = true;
