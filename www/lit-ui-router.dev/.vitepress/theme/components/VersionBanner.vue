<script setup lang="ts">
import { useData } from 'vitepress';
import {
  computed,
  onBeforeUnmount,
  onMounted,
  useTemplateRef,
  watchEffect,
} from 'vue';

import {
  lineLabel,
  lineVersion,
  aheadNotice,
  versionMenu,
} from '../../lines.ts';
import { bannerKind, pagePath, sameVersionPage } from '../../versions.ts';
import {
  goToVersionPage,
  isPlainClick,
  useDocsLine,
  useAheadLines,
  useVersions,
} from '../use-versions.ts';

const { page } = useData();

const { manifest, version } = useVersions();

const line = useDocsLine();

const ahead = useAheadLines();

const notice = computed(() =>
  page.value.isNotFound
    ? undefined
    : aheadNotice(
        manifest.value,
        ahead.value,
        `/${pagePath(page.value.relativePath)}`,
      ),
);

const kind = computed(() => {
  if (line.value) return 'line';

  const banner = bannerKind(manifest.value, version.value);

  return banner === 'none' && notice.value ? 'ahead' : banner;
});

/** The same page in the docs the banner links, and where to go when it has none: the released line from the notice, else the current docs. */
const target = computed(() => {
  if (kind.value === 'ahead' && notice.value) return notice.value;

  const { relativePath, isNotFound = false } = page.value;
  const { current } = manifest.value;

  const [entry] = line.value
    ? versionMenu(manifest.value, `/${pagePath(relativePath)}`, isNotFound)
        .entries
    : [];

  return (
    entry ?? {
      href: sameVersionPage(current, relativePath, isNotFound),
      fallback: current.path,
    }
  );
});

const href = computed(() => target.value.href);

const el = useTemplateRef('el');

let observer: ResizeObserver | undefined;

// CSS sets the one-line offset for first paint; this corrects it when the banner wraps.
onMounted(() =>
  watchEffect(() => {
    observer?.disconnect();
    const banner = el.value;
    const root = document.documentElement.style;

    if (!banner) return root.removeProperty('--vp-layout-top-height');
    observer = new ResizeObserver(() =>
      root.setProperty('--vp-layout-top-height', `${banner.offsetHeight}px`),
    );
    observer.observe(banner);
  }),
);

onBeforeUnmount(() => {
  observer?.disconnect();
  document.documentElement.style.removeProperty('--vp-layout-top-height');
});

function onClick(event: MouseEvent) {
  if (!isPlainClick(event)) return;
  event.preventDefault();
  void goToVersionPage(href.value, target.value.fallback);
}
</script>

<template>
  <div
    v-if="kind !== 'none' && version"
    ref="el"
    class="VersionBanner"
    role="note"
    aria-label="Docs version"
  >
    <p v-if="line">
      You're reading the {{ line.package }} {{ lineLabel(line.id) }} docs, from
      version {{ lineVersion(line) }}.
      <a :href target="_self" @click="onClick">Go to latest</a>
    </p>
    <p v-else-if="kind === 'ahead' && notice">
      These docs cover the next breaking release of {{ notice.package }}, which
      isn't on npm yet.
      <a :href target="_self" @click="onClick">Go to {{ notice.label }}</a>
    </p>
    <p v-else-if="kind === 'unreleased'">
      Unreleased docs from {{ version.label }}.
      <a :href target="_self" @click="onClick">Go to released</a>
    </p>
    <p v-else-if="kind === 'deprecated'">
      {{ version.label }} is no longer supported.
      <a :href target="_self" @click="onClick">Go to latest</a>
    </p>
    <p v-else>
      You're reading the {{ version.label }} docs.
      <a :href target="_self" @click="onClick">Go to latest</a>
    </p>
  </div>
</template>

<style>
:root:has(.VersionBanner) {
  --vp-layout-top-height: calc(
    var(--site-text-sm) * 1.5 + 2 * var(--site-space-2) +
      var(--site-border-width)
  );
}
</style>

<style scoped>
.VersionBanner {
  position: fixed;
  inset-block-start: 0;
  inset-inline: 0;
  z-index: var(--vp-z-index-layout-top);
  padding: var(--site-space-2) var(--site-space-4);
  border-block-end: var(--site-border-width) solid var(--site-color-line);
  background-color: var(--site-color-surface-soft);
  color: var(--site-color-text);
  font-size: var(--site-text-sm);
  line-height: 1.5;
  text-align: center;
}

.VersionBanner p {
  margin: 0;
}

.VersionBanner a {
  color: var(--site-color-interaction);
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 2px;
}

@media (hover: hover) and (pointer: fine) {
  .VersionBanner a:hover {
    color: var(--site-color-interaction-hover);
  }
}

.VersionBanner a:focus-visible {
  outline: var(--site-focus-ring-width) solid var(--site-color-interaction);
  outline-offset: var(--site-focus-ring-offset);
}
</style>
