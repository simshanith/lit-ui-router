import assert from 'node:assert/strict';

import { StateObject } from 'ui-router-runtime';

import { installServerLocation } from '../src/location.ts';
import { createRouter, useRouterKind } from './router-kind.ts';
import { runSettlePendingCases } from './settle-pending-cases.ts';

useRouterKind('ui-router-runtime');

// The plugin needs ./compat, which patches this method onto the class.
assert.equal('parameters' in StateObject.prototype, false);

runSettlePendingCases('ui-router-runtime', () =>
  installServerLocation(createRouter()),
);
