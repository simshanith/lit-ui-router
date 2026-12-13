// theme/components/VPSidebarItem.vue is derived from VitePress's component and
// leans on its composable. Assert the installed sources are the ones it was
// diffed against.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const upstream = (path: string): string =>
  readFileSync(
    fileURLToPath(
      import.meta.resolve(`vitepress/dist/client/theme-default/${path}`),
    ),
    'utf8',
  );

const sha256 = (source: string): string =>
  createHash('sha256').update(source).digest('hex');

const REDIFF =
  'the installed source changed: re-diff .vitepress/theme/components/VPSidebarItem.vue against it, then update this pin and the version the component names';

describe('the sidebar item override', () => {
  it('is derived from the installed VPSidebarItem.vue', () => {
    assert.equal(
      sha256(upstream('components/VPSidebarItem.vue')),
      'dcd66101815b29fc34de858cbbfa8d4c4c8dc5cd10da07ba22848e6b9bf6090f',
      REDIFF,
    );
  });

  it('opens a group on the state the installed composable sets up', () => {
    assert.equal(
      sha256(upstream('composables/sidebar.js')),
      '5b424d7dfa761781e15c86f9d903b8e953150eb1a719759caf2199057a6265e9',
      REDIFF,
    );
  });

  it('replaces the import the vite.config.ts alias matches', () => {
    assert.match(
      upstream('components/VPSidebarGroup.vue'),
      /^import VPSidebarItem from "\.\/VPSidebarItem\.vue";$/m,
    );
  });
});
