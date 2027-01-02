import { join } from 'node:path';

import { readJsonc } from '@tools/shared/jsonc.ts';
import * as v from 'valibot';

const WranglerAssets = v.object({
  assets: v.object({ run_worker_first: v.array(v.string()) }),
});

/** The docs site's `run_worker_first` patterns. */
export const WORKER_FIRST: readonly string[] = readJsonc(
  join(import.meta.dirname, '../../wrangler.jsonc'),
  WranglerAssets,
).assets.run_worker_first;
