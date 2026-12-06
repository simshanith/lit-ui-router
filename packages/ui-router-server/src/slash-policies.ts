/**
 * The trailing-slash policy each router formats with. Set when
 * {@link url-config!applyUrlConfig | `applyUrlConfig`} installs its url
 * decorator, so a url decorator applied later knows it sits above that one.
 */

import type { UIRouter } from '@uirouter/core';

import type { TrailingSlashPolicy } from './trailing-slash.ts';

/** @internal */
export const slashPolicies: WeakMap<UIRouter, TrailingSlashPolicy | undefined> =
  new WeakMap();
