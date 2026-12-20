<script setup lang="ts">
// The hero logo with four glints over its flames: the Map's current state lights them, and a spring leans them toward the pointer or focus.
import VPImage from 'vitepress/dist/client/theme-default/components/VPImage.vue';
import { useData } from 'vitepress';
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue';
import { mapSignal, onFlare } from './home-map';

const { frontmatter } = useData();

const layer = useTemplateRef('layer');

/** Each glint's centre as a percentage of the logo box, its size as a fraction of it, and the flame's state. */
const GLINTS = [
  { x: 50, y: 30, size: 0.4, color: '0 232 255', state: '' },
  { x: 25, y: 74, size: 0.26, color: '255 224 163', state: 'mymessages' },
  { x: 50, y: 74, size: 0.26, color: '0 255 255', state: 'contacts' },
  { x: 75, y: 74, size: 0.26, color: '255 224 163', state: 'prefs' },
] as const;

const STEP = 1 / 120;

/** Steps one frame may take, so a long frame catches up without a spiral. */
const MAX_STEPS = 12;

/** How long a pointer or focus signal steers before the idle orbit takes over. */
const SIGNAL_MS = 3500;

/** The glints' travel against the lean, in CSS pixels. */
const TRAVEL = 26 * 0.55;

// A critically damped spring toward (tx, ty).
const lean = { rate: 4.5, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 };

const levels = GLINTS.map(() => ({ lit: 0, flare: 0 }));

let signal: { x: number; y: number } | undefined;

let lastInput = -Infinity;

let reduced = false;

let visible = false;

let looping = false;

let last = 0;

let pending = 0;

let box: DOMRect | undefined;

const topOf = (name: string) => name.split('.')[0];

// The root always holds a little; a flame lights while its subtree is active, brighter when deeper.
function target(state: string): number {
  const current = mapSignal.current;
  const top = topOf(current);

  if (state === '') return GLINTS.some((g) => g.state === top) ? 0.35 : 0.8;

  return state === top ? 0.5 + 0.17 * current.split('.').length : 0;
}

function settleLevels() {
  GLINTS.forEach((g, index) => {
    levels[index].lit = target(g.state);
    levels[index].flare = 0;
  });
}

const steering = (now: number) =>
  signal !== undefined && now - lastInput <= SIGNAL_MS;

function aim(now: number, rect: DOMRect) {
  if (!signal || !steering(now)) {
    const t = now / 1000 + 2;
    lean.tx = 0.5 * Math.cos(t * 0.29);
    lean.ty = 0.35 * Math.sin(t * 0.41);

    return;
  }

  // Lean saturates: a far signal gives direction, a near one magnitude.
  const vx = (signal.x - rect.left - rect.width / 2) / rect.width;
  const vy = (signal.y - rect.top - rect.height / 2) / rect.width;
  const k = 1 / (Math.hypot(vx, vy) + 0.6);
  lean.tx = vx * k;
  lean.ty = vy * k;
}

function tick(h: number) {
  const w = lean.rate;
  lean.vx += (w * w * (lean.tx - lean.x) - 2 * w * lean.vx) * h;
  lean.vy += (w * w * (lean.ty - lean.y) - 2 * w * lean.vy) * h;
  lean.x += lean.vx * h;
  lean.y += lean.vy * h;

  GLINTS.forEach((g, index) => {
    const level = levels[index];
    level.lit += (target(g.state) - level.lit) * (1 - Math.exp(-5 * h));
    level.flare *= Math.exp(-2.4 * h);
  });
}

function render(now: number) {
  const el = layer.value;

  if (!el) return;

  const rect = box ?? el.getBoundingClientRect();
  const w = rect.width;
  const at = steering(now) && signal ? signal : undefined;
  const lx = at?.x ?? rect.left + w / 2 + lean.x * w;
  const ly = at?.y ?? rect.top + w / 2 + lean.y * w;

  [...el.children].forEach((child, index) => {
    if (!(child instanceof HTMLElement)) return;

    const g = GLINTS[index];
    const { lit, flare } = levels[index];
    const gx = rect.left + (g.x / 100) * w;
    const gy = rect.top + (g.y / 100) * w;

    const near = Math.exp(
      -((gx - lx) ** 2 + (gy - ly) ** 2) / (2 * (w * 0.38) ** 2),
    );

    const scale = 1 + 0.3 * flare;
    child.style.transform = `translate3d(${(-lean.x * TRAVEL).toFixed(2)}px, ${(-lean.y * TRAVEL).toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
    child.style.opacity = Math.min(
      0.75,
      0.45 * lit + 0.45 * flare + 0.15 * near,
    ).toFixed(3);
  });
}

const canRun = () =>
  !mapSignal.paused && !reduced && !document.hidden && visible;

function frame(now: number) {
  if (!canRun()) {
    looping = false;

    return;
  }

  pending += Math.min((now - last) / 1000, 0.1);
  last = now;

  const el = layer.value;
  box = el?.getBoundingClientRect();

  if (box) aim(now, box);

  for (let n = 0; pending >= STEP && n < MAX_STEPS; n++) {
    tick(STEP);
    pending -= STEP;
  }

  render(now);
  requestAnimationFrame(frame);
}

function wake() {
  if (looping || !canRun()) return;

  looping = true;
  last = performance.now();
  requestAnimationFrame(frame);
}

// Reduced motion, or a pause: the glints hold a still pose at the state's levels.
function still() {
  lean.tx = 0.2;
  lean.ty = -0.15;
  lean.x = lean.tx;
  lean.y = lean.ty;
  lean.vx = 0;
  lean.vy = 0;
  rest();
}

// While the loop sleeps, the levels jump to the state's.
function rest() {
  settleLevels();
  box = undefined;
  render(performance.now());
}

function refresh() {
  if (canRun()) wake();
  else rest();
}

function steer(x: number, y: number) {
  signal = { x, y };
  lastInput = performance.now();
  wake();
}

function onPointer(event: PointerEvent) {
  if (event.pointerType === 'touch') return;

  steer(event.clientX, event.clientY);
}

// Keyboard focus steers too; focus-visible only, so a click does not signal twice.
function onFocus(event: FocusEvent) {
  const el = event.target;

  if (!(el instanceof Element) || !el.matches(':focus-visible')) return;

  const rect = el.getBoundingClientRect();
  steer(rect.left + rect.width / 2, rect.top + rect.height / 2);
}

let motion: MediaQueryList | undefined;

function onMotion() {
  reduced = motion?.matches ?? false;

  if (reduced) still();
  else wake();
}

let observer: IntersectionObserver | undefined;

let stopFlare: (() => void) | undefined;

function onStateFlare(name: string, amount: number) {
  const top = topOf(name);

  GLINTS.forEach((g, index) => {
    const root = g.state === '';

    if (g.state !== top && !(root && !name.includes('.'))) return;

    const level = levels[index];
    level.flare = Math.min(1, level.flare + (root ? amount * 0.5 : amount));
  });

  refresh();
}

watch(() => mapSignal.current, refresh);

watch(
  () => mapSignal.paused,
  () => wake(),
);

onMounted(() => {
  motion = matchMedia('(prefers-reduced-motion: reduce)');
  reduced = motion.matches;
  motion.addEventListener('change', onMotion);
  addEventListener('pointermove', onPointer, { passive: true });
  addEventListener('pointerdown', onPointer, { passive: true });
  document.addEventListener('focusin', onFocus);
  document.addEventListener('visibilitychange', wake);
  stopFlare = onFlare(onStateFlare);

  observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    mapSignal.heroVisible = visible;
    wake();
  });

  if (layer.value) observer.observe(layer.value);
  still();
  wake();
});

onBeforeUnmount(() => {
  motion?.removeEventListener('change', onMotion);
  removeEventListener('pointermove', onPointer);
  removeEventListener('pointerdown', onPointer);
  document.removeEventListener('focusin', onFocus);
  document.removeEventListener('visibilitychange', wake);
  stopFlare?.();
  observer?.disconnect();
  mapSignal.heroVisible = false;
  visible = false;
});
</script>

<template>
  <VPImage
    v-if="frontmatter.hero?.image"
    class="image-src"
    :image="frontmatter.hero.image"
  />
  <div ref="layer" class="glints" aria-hidden="true">
    <div
      v-for="g in GLINTS"
      :key="g.state"
      class="glint"
      :style="{
        insetInlineStart: `${g.x}%`,
        insetBlockStart: `${g.y}%`,
        inlineSize: `${g.size * 100}%`,
        '--glint': g.color,
      }"
    />
  </div>
</template>

<style scoped>
/* The logo's box, in the logo's grid cell. */
.glints {
  grid-area: 1 / 1;
  position: relative;
  inline-size: var(--hero-logo-size);
  aspect-ratio: 1;
  pointer-events: none;
}

.glint {
  position: absolute;
  aspect-ratio: 1;
  translate: -50% -50%;
  border-radius: 50%;
  background: radial-gradient(
    closest-side,
    rgb(var(--glint) / 0.95),
    rgb(var(--glint) / 0.3) 50%,
    transparent
  );
  mix-blend-mode: overlay;
  opacity: 0;
  will-change: transform, opacity;
}

:global(.dark) .glint {
  mix-blend-mode: plus-lighter;
}

@media (forced-colors: active) {
  .glints {
    display: none;
  }
}
</style>
