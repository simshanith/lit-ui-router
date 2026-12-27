<script setup lang="ts">
// One view of the Sample App Map's views panel: what a state renders, holding the views that fill the <ui-view>s it declares.
import { computed } from 'vue';
import { STATES, type LiveView } from './sample-app-map';

const props = defineProps<{
  /** The views drawn, the root's first. */
  views: LiveView[];
  /** The state whose view this box is. */
  name: string;
  /** The state drawn solid: the deepest still on the path. */
  solid?: string;
}>();

const view = computed(() =>
  props.views.find((each) => each.name === props.name),
);

const inside = computed(() =>
  props.views.filter((each) => STATES[each.name].view?.in === props.name),
);

const target = STATES[props.name].view;
</script>

<template>
  <div
    v-if="view"
    class="view"
    :class="[view.phase, { root: !target, solid: name === solid }]"
  >
    <span
      ><template v-if="target"
        >ui-view
        <b v-if="target.name !== '$default'">{{ target.name }}</b>
        → </template
      ><i>{{ STATES[name].comp }}</i></span
    >
    <SampleAppMapViews
      v-for="each in inside"
      :key="each.key"
      :views
      :name="each.name"
      :solid
    />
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

.view > span b {
  font-weight: 500;
  color: var(--uird-ink);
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
