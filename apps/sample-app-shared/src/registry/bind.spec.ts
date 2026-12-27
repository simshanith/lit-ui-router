import { expect, it } from 'vitest';
import { prefsTable } from 'sample-app-routes/state-table/prefs';

import { bindStates } from './bind.js';

it("adds a binding's data to its table row's", () => {
  const [prefs] = bindStates(prefsTable, { prefs: { data: { title: 'P' } } });

  expect(prefs.data).toEqual({ title: 'P', requiresAuth: true });
});
