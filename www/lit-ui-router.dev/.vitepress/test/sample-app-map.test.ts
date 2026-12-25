import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { workspaceRoot } from '@tools/bootstrap/root.ts';
import { stateTable } from 'sample-app-routes/state-table';

import {
  BOXES,
  drawnViews,
  GUARDED,
  pathOf,
  STATES,
} from '../theme/components/sample-app-map.ts';

interface Row {
  name: string;
  url?: unknown;
  resolves?: readonly string[];
}

const APPS = join(workspaceRoot, 'apps');

const SHARED_APP = join(APPS, 'sample-app-shared/src/app');

// The components with a uiCanExit hook, by the state that renders them.
const EXIT_GUARDS = {
  'mymessages.compose': 'sample-app-lit-vanilla/src/app/mymessages/Compose.ts',
  'contacts.contact.edit': 'sample-app-shared/src/app/contacts/EditContact.ts',
};

const rows = new Map<string, Row>(stateTable.map((row) => [row.name, row]));

const viewsAt = (name: string) =>
  drawnViews(pathOf(name).map((state) => ({ name: state }))).map(
    (view) => view.name,
  );

describe('Sample App Map', () => {
  for (const { name } of BOXES) {
    it(`draws ${name} as the sample app declares it`, () => {
      const row = rows.get(name);

      assert.ok(row, `${name} is not in the sample app's state table`);

      const { url, resolve } = STATES[name];

      const declared = String(row.url);

      // A parameter segment is drawn with an example value.
      if (!declared.includes(':')) assert.equal(url, declared);

      assert.deepEqual(resolve?.split(', ') ?? [], row.resolves ?? []);
    });
  }

  it('frames the modules whose states the sample app marks requiresAuth', () => {
    for (const name of GUARDED) {
      // The module's states file imports its components, so its literals are read as text.
      const source = readFileSync(join(SHARED_APP, name, 'states.ts'), 'utf8');

      assert.match(source, /requiresAuth: true/, name);
    }
  });

  it('guards the exit of the states whose components define uiCanExit', () => {
    const guarded = BOXES.map(({ name }) => name).filter(
      (name) => STATES[name].canExit,
    );

    assert.deepEqual(guarded.sort(), Object.keys(EXIT_GUARDS).sort());

    for (const file of Object.values(EXIT_GUARDS))
      assert.match(
        readFileSync(join(APPS, file), 'utf8'),
        /uiCanExit = /,
        file,
      );
  });

  it('draws a view in the <ui-view> it targets, replacing a shallower state there', () => {
    assert.deepEqual(viewsAt('mymessages.messagelist.message'), [
      '',
      'mymessages',
      'mymessages.messagelist',
      'mymessages.messagelist.message',
    ]);
    assert.deepEqual(viewsAt('mymessages.compose'), ['', 'mymessages.compose']);
    assert.deepEqual(viewsAt('contacts.contact.edit'), [
      '',
      'contacts',
      'contacts.contact.edit',
    ]);
  });
});
