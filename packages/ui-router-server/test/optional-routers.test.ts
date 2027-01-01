// What a consumer's install resolves: the built package beside one router, or neither, outside this workspace.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { readPackageProbe } from '@tools/bundle-probe/entries';

const packageDir = fileURLToPath(new URL('..', import.meta.url));

const dirs: string[] = [];

after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const install = (...packages: string[]): string => {
  const app = mkdtempSync(path.join(tmpdir(), 'optional-routers-'));
  dirs.push(app);
  const modules = path.join(app, 'node_modules');

  for (const part of ['package.json', 'dist'])
    cpSync(
      path.join(packageDir, part),
      path.join(modules, 'ui-router-server', part),
      { recursive: true },
    );

  for (const name of packages) {
    const source = realpathSync(path.join(packageDir, 'node_modules', name));

    cpSync(source, path.join(modules, name), {
      recursive: true,
      filter: (file) => path.relative(source, file) !== 'node_modules',
    });
  }

  return app;
};

const importIn = (app: string, entries: string[], condition?: string) => {
  const args = condition ? [`--conditions=${condition}`] : [];

  const script = `
    for (const entry of ${JSON.stringify(entries)})
      await import(entry).catch((error) => {
        console.log(entry, error.code, error.message);
      });`;

  const run = spawnSync(
    process.execPath,
    [...args, '--input-type=module', '--eval', script],
    { cwd: app, encoding: 'utf8' },
  );

  assert.equal(run.status, 0, run.stderr);

  return run.stdout.trim();
};

const { entries } = readPackageProbe(packageDir);

const RUNTIME_ENTRY = 'ui-router-server/location/runtime';

// vite's own import needs vite installed.
const otherEntries = entries
  .filter(({ label }) => label !== 'vite' && label !== 'location/runtime')
  .map(({ label }) =>
    label === 'index' ? 'ui-router-server' : `ui-router-server/${label}`,
  );

describe('an install with one router', () => {
  for (const condition of ['development', 'production']) {
    it(`loads every other entry without ui-router-runtime (${condition})`, () => {
      const app = install('@uirouter/core', 'escape-html');

      assert.ok(otherEntries.includes('ui-router-server/location'));
      assert.equal(importIn(app, otherEntries, condition), '');
    });

    it(`loads location/runtime without @uirouter/core (${condition})`, () => {
      const app = install('ui-router-runtime');

      assert.equal(importIn(app, [RUNTIME_ENTRY], condition), '');
      assert.match(
        importIn(app, ['ui-router-server/location'], condition),
        /ERR_MODULE_NOT_FOUND .*'@uirouter\/core'/,
      );
    });
  }

  it("fails to load location/runtime without ui-router-runtime, with Node's own error", () => {
    assert.match(
      importIn(install(), [RUNTIME_ENTRY]),
      /^ui-router-server\/location\/runtime ERR_MODULE_NOT_FOUND Cannot find package 'ui-router-runtime'/,
    );
  });
});
