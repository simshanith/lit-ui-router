// The one axis the type system can't see: what is actually on disk. TS cannot
// enumerate a directory, so this is the runtime half of the pin embeds.test-d.ts
// makes at compile time. An example directory missing from embeds.ts is never
// built, never typechecked and never seeded with node_modules by postinstall —
// it rots silently, so fail the build instead.
import assert from 'node:assert/strict';
import {
  existsSync,
  globSync,
  readFileSync,
  readdirSync,
  statSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  EXAMPLE_NAMES,
  type ExampleName,
  isDevtoolsExample,
  RESERVED_NAMES,
} from './embeds.ts';

const root = dirname(fileURLToPath(import.meta.url));

/** Directories under examples/ that are examples: the tutorials, not the workspace member. */
function exampleDirs(): string[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'node_modules')
    .filter((entry) => {
      try {
        return statSync(join(root, entry.name, 'package.json')).isFile();
      } catch {
        return false;
      }
    })
    .map((entry) => entry.name)
    .sort();
}

describe('embeds manifest', () => {
  it('declares every example directory, and no others', () => {
    assert.deepEqual(exampleDirs(), [...EXAMPLE_NAMES].sort());
  });

  it("leaves the docs pages' slugs under /examples/ to them", () => {
    const reserved: readonly string[] = RESERVED_NAMES;

    assert.deepEqual(
      exampleDirs().filter((dir) => reserved.includes(dir)),
      [],
    );
  });
});

const READS_DEVTOOLS_QUERY =
  "new URLSearchParams(location.search).has('devtools')";

const MOUNTS_DEVTOOLS_PLUGIN = /\.plugin\(\s*DevtoolsPlugin\b/;

/** Whether one of the example's own sources mounts the devtools panel when the page URL has `?devtools`. */
const mountsDevtoolsOnQuery = (example: string, files: string[]): boolean =>
  globSync(files, { cwd: join(root, example) })
    .map((file) => readFileSync(join(root, example, file), 'utf8'))
    .some(
      (source) =>
        source.includes(READS_DEVTOOLS_QUERY) &&
        MOUNTS_DEVTOOLS_PLUGIN.test(source),
    );

describe('devtools flag', () => {
  const flagged = EXAMPLE_NAMES.filter(isDevtoolsExample);

  it('is set on some example', () => {
    assert.notDeepEqual(flagged, []);
  });

  it('is set only where src/main.ts mounts the panel on ?devtools', () => {
    assert.deepEqual(
      flagged.filter((name) => !mountsDevtoolsOnQuery(name, ['src/main.ts'])),
      [],
    );
  });

  it('is set wherever a source mounts the panel on ?devtools', () => {
    assert.deepEqual(
      EXAMPLE_NAMES.filter(
        (name) =>
          !isDevtoolsExample(name) &&
          mountsDevtoolsOnQuery(name, ['src/**/*.{ts,js}', 'public/*.js']),
      ),
      [],
    );
  });
});

/** An example's index.html: at its root for vite, or in the `public/` it serves as-is. */
function indexPage(example: string): string | undefined {
  return ['index.html', 'public/index.html'].find((page) =>
    existsSync(join(root, example, page)),
  );
}

/** The `<script type="importmap">` JSON in an example's index.html, if it has one. */
function importMap(example: string): Record<string, string> | undefined {
  const page = indexPage(example);

  if (!page) return undefined;

  const script = /<script type="importmap">([\s\S]*?)<\/script>/.exec(
    readFileSync(join(root, example, page), 'utf8'),
  );

  // SAFETY: an import map is `{ imports: { specifier: url } }`; its example's pin rule fails on a non-URL
  return script
    ? (JSON.parse(script[1]) as { imports: Record<string, string> }).imports
    : undefined;
}

/** Package name and exact version from an esm.sh URL such as `https://esm.sh/*@scope/pkg@1.2.3/path`. */
function esmShPin(url: string) {
  const { host, pathname } = new URL(url);
  const pin = /^\/\*?((?:@[^/]+\/)?[^@/]+)@([^/]+)/.exec(pathname);

  assert.ok(
    host === 'esm.sh' && pin,
    `${url} is not an esm.sh URL with an exact version`,
  );

  return { name: pin[1], version: pin[2] };
}

/** Package name and exact version from a jsDelivr URL for a published file or folder, such as `https://cdn.jsdelivr.net/npm/@scope/pkg@1.2.3/path.js`; `+esm` and `.min.js` URLs can be jsDelivr's own builds. */
function jsDelivrFilePin(url: string) {
  const { host, pathname } = new URL(url);

  const pin =
    /^\/npm\/((?:@[^/]+\/)?[^@/]+)@(\d+\.\d+\.\d+(?:-[^/]+)?)\/(?:.*(?:\/|(?<!\.min)\.js))?$/.exec(
      pathname,
    );

  assert.ok(
    host === 'cdn.jsdelivr.net' && pin,
    `${url} is not a jsDelivr URL for a published file at an exact version`,
  );

  return { name: pin[1], version: pin[2] };
}

/** How each example with an import map writes its CDN URLs. */
const PIN_RULES: Partial<Record<ExampleName, typeof esmShPin>> = {
  'helloworld-buildless': esmShPin,
  'helloworld-buildless-runtime': jsDelivrFilePin,
};

describe('import maps', () => {
  it('have a pin rule for each example that has one', () => {
    assert.deepEqual(
      EXAMPLE_NAMES.filter((example) => importMap(example)),
      Object.keys(PIN_RULES),
    );
  });

  // Example bumps regenerate package-lock.json; the CDN URLs only move by hand.
  it('pin each CDN URL to the version package-lock.json installs', () => {
    const maps = EXAMPLE_NAMES.flatMap((example) => {
      const imports = importMap(example);
      const pinOf = PIN_RULES[example];

      return imports && pinOf ? [{ example, imports, pinOf }] : [];
    });

    assert.notDeepEqual(maps, [], 'no example has an import map to check');

    const drift = maps.flatMap(({ example, imports, pinOf }) => {
      // SAFETY: npm lockfile v3 keys installed packages by `node_modules/<name>`
      const lock = JSON.parse(
        readFileSync(join(root, example, 'package-lock.json'), 'utf8'),
      ) as { packages: Record<string, { version?: string }> };

      return Object.values(imports).flatMap((url) => {
        const { name, version } = pinOf(url);
        const locked = lock.packages[`node_modules/${name}`]?.version;
        const fixed = url.replace(`${name}@${version}`, `${name}@${locked}`);

        return locked === version
          ? []
          : [
              `examples/${example}/${indexPage(example)}: update ${url} to ${fixed} (package-lock.json installs ${name}@${locked})`,
            ];
      });
    });

    assert.deepEqual(drift, []);
  });
});
