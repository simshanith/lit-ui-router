import type { Manifest } from 'vite';
import { describe, expect, it } from 'vitest';

import {
  appListErrors,
  lazyModules,
  loadPlan,
  overCeiling,
} from './route-sizes.core.ts';

const manifest: Manifest = {
  'index.html': {
    file: 'index.js',
    isEntry: true,
    imports: ['_lit.js'],
    dynamicImports: ['src/main.ts'],
  },
  '_lit.js': { file: 'lit.js' },
  '_shared.js': { file: 'shared.js' },
  'src/main.ts': {
    file: 'main.js',
    css: ['main.css'],
    dynamicImports: ['src/app/contacts/states.ts', 'devtools.js', 'extra.js'],
  },
  'src/app/contacts/states.ts': {
    file: 'contacts.js',
    imports: ['_lit.js', '_shared.js'],
  },
  'devtools.js': { file: 'devtools.js', imports: ['_lit.js'] },
  'extra.js': { file: 'extra.js' },
};

const rules = {
  boot: ['src/main.ts'],
  devtools: ['devtools.js'],
  optional: ['extra.js'],
};

const shell = ['index.js', 'lit.js', 'main.css', 'main.js'];

const withContacts = [...shell, 'contacts.js', 'shared.js'].sort();

const planned = (overrides = {}) =>
  Object.fromEntries(
    [...loadPlan(manifest, ['contacts'], { ...rules, ...overrides })].map(
      ([route, files]) => [route, [...files].sort()],
    ),
  );

describe('lazyModules', () => {
  it('names the table rows that are future states', () => {
    expect(
      lazyModules([{ name: 'app' }, { name: 'contacts.**' }]),
    ).toStrictEqual(['contacts']);
  });
});

describe('loadPlan', () => {
  it('adds a lazy module and its static imports on its own route', () => {
    expect(planned()).toStrictEqual({
      shell,
      contacts: withContacts,
      'every module': withContacts,
      devtools: ['devtools.js'],
    });
  });

  it('throws on a dynamic import no rule names', () => {
    expect(() =>
      loadPlan(
        {
          ...manifest,
          'extra.js': { file: 'extra.js', dynamicImports: ['new.js'] },
          'new.js': { file: 'new.js' },
        },
        ['contacts'],
        { ...rules, boot: ['src/main.ts', 'extra.js'], optional: [] },
      ),
    ).toThrow(/extra\.js imports new\.js, which no rule names/);
  });

  it('throws on a rule that matches no chunk', () => {
    expect(() => planned({ optional: ['extra.js', 'gone.js'] })).toThrow(
      /No chunk ends with gone\.js/,
    );
  });

  it('throws on a manifest with no entry', () => {
    expect(() =>
      loadPlan(
        { ...manifest, 'index.html': { file: 'index.js' } },
        ['contacts'],
        rules,
      ),
    ).toThrow(/no entry/);
  });
});

describe('overCeiling', () => {
  const size = (route: string, gzip: number) => ({
    route,
    raw: 0,
    gzip,
    brotli: 0,
  });

  it('names a gated row over its ceiling, and passes one at or under it', () => {
    const failures = overCeiling(
      {
        app: 'vanilla',
        routes: [
          size('shell', 2 * 1024 + 1),
          size('every module', 3 * 1024),
          size('contacts', 9 * 1024),
        ],
      },
      { shell: 2, 'every module': 3 },
    );

    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatch(/^vanilla: shell is 2\.0 KiB gzip, over 2\./);
  });
});

describe('appListErrors', () => {
  it('passes when every app folder has a measured build', () => {
    expect(appListErrors(['app-a/dist/x'], ['app-a'])).toStrictEqual([]);
  });

  it('names an unlisted folder and a listed app with none', () => {
    const errors = appListErrors(['app-a/dist'], ['app-b']);

    expect(errors).toHaveLength(2);
    expect(errors[0]).toMatch(/^app-b is not in/);
    expect(errors[1]).toMatch(/^apps\/app-a is listed/);
  });
});
