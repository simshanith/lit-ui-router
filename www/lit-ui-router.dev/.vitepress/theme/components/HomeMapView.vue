<script setup lang="ts">
// One <ui-view> box of the home Map's views panel, holding the next one down the path.
import { STATES, type NestedView } from './home-map';

defineProps<{
  views: NestedView[];
  at: number;
  /** The index drawn solid: the deepest view still on the path. */
  solid: number;
}>();
</script>

<template>
  <div
    v-if="views[at]"
    :key="views[at].key"
    class="view"
    :class="[views[at].phase, { root: at === 0, solid: at === solid }]"
  >
    <span
      ><template v-if="at > 0">&lt;ui-view&gt; → </template
      ><i>&lt;{{ STATES[views[at].name].comp }}&gt;</i></span
    >
    <HomeMapView :views :at="at + 1" :solid />
  </div>
</template>

<style scoped>
.view {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-inline-size: 0;
  min-block-size: 30px;
  padding: 6px;
  border: var(--site-border-width) dashed var(--uird-rule);
  border-radius: var(--site-radius-control);
}

.root {
  flex: 1;
}

.solid {
  border-style: solid;
  border-color: var(--uird-active);
  background: var(--uird-active-wash);
}

.view > span {
  overflow: hidden;
  font: var(--site-text-caption) var(--uird-font-mono);
  color: var(--uird-muted);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.view > span i {
  font-style: normal;
  color: var(--uird-active);
}

@media (prefers-reduced-motion: no-preference) {
  .view {
    transition:
      opacity 220ms var(--ease-out),
      transform 220ms var(--ease-out),
      border-color 220ms var(--ease-out);
  }

  .enter {
    opacity: 0;
    transform: translateY(4px) scale(0.98);
  }

  .leave {
    opacity: 0;
    transform: scale(0.97);
  }
}
</style>
