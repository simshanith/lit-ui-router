// `turbo run gate --filter=<pkg>` is the scoped local gate, so a lane dropped
// from its `dependsOn` is skipped without an error.
import assert from 'node:assert/strict';
import { it } from 'node:test';

import { plannedTaskIds } from './turbo.ts';

// Nothing else in its gate plan depends on these five, so a dropped edge can't be masked.
const PKG = '@tools/postcss-lit-html';

const EXPECTED = [
  `${PKG}#build`,
  `${PKG}#typecheck`,
  `${PKG}#lint`,
  `${PKG}#test`,
  `${PKG}#format:check`,
];

it('gate plans build, typecheck, lint, test and format:check', async () => {
  const planned = await plannedTaskIds(['gate'], undefined, PKG);
  const missing = EXPECTED.filter((id) => !planned.has(id));

  assert.deepEqual(
    missing,
    [],
    `turbo run gate --filter=${PKG} does not plan ${missing.join(', ')}; restore it in \`gate\`'s dependsOn in turbo.json`,
  );
});
