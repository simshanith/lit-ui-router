import { installServerLocation } from '../src/location.ts';
import { createRouter } from './router-kind.ts';
import {
  loadStickyPlugin,
  runSettlePendingCases,
} from './settle-pending-cases.ts';

runSettlePendingCases(
  '@uirouter/core',
  () => installServerLocation(createRouter()),
  await loadStickyPlugin(),
);
