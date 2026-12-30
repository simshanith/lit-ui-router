import { type DefaultTheme, useData } from 'vitepress';
import { computed, onMounted, shallowRef } from 'vue';

import type { DocsLine } from '../lines.ts';
import {
  BUNDLED_MANIFEST,
  fetchManifest,
  versionOf,
  type VersionManifest,
} from '../versions.ts';

const manifest = shallowRef<VersionManifest>(BUNDLED_MANIFEST);

let refresh: Promise<void> | undefined;

/** The package line this build holds; undefined in a build of a whole site. */
export function useDocsLine() {
  const { theme } = useData<DefaultTheme.Config & { docsLine?: DocsLine }>();

  return computed(() => theme.value.docsLine);
}

/** The packages whose next major these docs cover ahead of npm, each with the line of its latest release. */
export function useUnreleasedMajors() {
  const { theme } = useData<
    DefaultTheme.Config & { unreleasedMajors?: Record<string, string> }
  >();

  return computed(() => theme.value.unreleasedMajors ?? {});
}

/** The version manifest, bundled first and then the live `/versions.json`, and the version this build serves. */
export function useVersions() {
  const { site } = useData();

  onMounted(() => {
    refresh ??= fetchManifest().then((live) => {
      if (live) manifest.value = live;
    });
  });

  return {
    manifest,
    version: computed(() => versionOf(manifest.value, site.value.base)),
  };
}

/** Each version is its own VitePress app: load the same page there when it exists, else that version's home. */
export async function goToVersionPage(href: string, home: string) {
  const response = await fetch(href, { method: 'HEAD' }).catch(() => null);
  // Only a 404 proves the page is missing; a failed or blocked HEAD still goes there.
  location.assign(response?.status === 404 ? home : href);
}

/** True for a plain primary click the page may take over. */
export function isPlainClick(event: MouseEvent): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}
