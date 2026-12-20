<script setup lang="ts">
// The sample app's states drawn as the ui-router-devtools Map, driven by a simulated router in ui-router's lifecycle order.
import { route } from 'ui-router-devtools/dist/element/route.js';
import type { Routed } from 'ui-router-devtools/dist/element/route.js';
import { withBase } from 'vitepress';
import {
  computed,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  shallowRef,
  useTemplateRef,
} from 'vue';
import SampleAppMapViews from './SampleAppMapViews.vue';
import {
  BOXES,
  GATE,
  HEAD,
  INITIAL_STATE,
  RECTS,
  STATES,
  VIEW_HEIGHT,
  VIEW_WIDTH,
  drawnViews,
  isGuarded,
  parentOf,
  pathOf,
  shortName,
  urlOf,
  type LiveView,
} from './sample-app-map';

const figure = useTemplateRef('figure');

const edgeLayer = useTemplateRef('edgeLayer');

const current = ref(INITIAL_STATE);

const paused = ref(false);

let visible = false;

const onPath = reactive(new Set(pathOf(INITIAL_STATE)));

interface Running {
  exiting: Set<string>;
  entering: Set<string>;
  retained: Set<string>;
}

const running = shallowRef<Running>();

const resolving = reactive(new Set<string>());

const rejected = reactive(new Set<string>());

const authed = ref(false);

const bounce = ref(false);

const url = ref(urlOf(INITIAL_STATE));

let viewKey = 0;

const asView = (name: string): LiveView => ({
  key: viewKey++,
  name,
  phase: 'in',
});

// Every state's views, laid under the live ones so a transition never changes the panel's height.
const RESERVE = BOXES.map(({ name }) => drawnViews(pathOf(name).map(asView)));

const views = reactive<LiveView[]>(pathOf(INITIAL_STATE).map(asView));

const drawn = computed(() => drawnViews(views));

const solid = computed(
  () => views.filter((view) => view.phase !== 'leave').at(-1)?.name,
);

interface LogLine {
  text: string;
  tone: '' | 'start' | 'ok' | 'err' | 'warn';
}

const LOG_LINES = 7;

// A fixed set of rows, the newest at the bottom: a new line changes each row's text and moves no row.
const logLines = ref<LogLine[]>([
  ...Array.from({ length: LOG_LINES - 1 }, (): LogLine => ({
    text: '',
    tone: '',
  })),
  { text: `router ready at ${INITIAL_STATE}`, tone: 'ok' },
]);

function log(text: string, tone: LogLine['tone'] = '') {
  logLines.value = [...logLines.value.slice(1), { text, tone }];
}

const announcement = ref('');

// Only a transition the reader asked for is announced; autoplay stays silent.
function announce(text: string) {
  if (performance.now() < manualUntil) announcement.value = text;
}

type Role =
  | 'current'
  | 'ancestor'
  | 'inactive'
  | 'entering'
  | 'exiting'
  | 'retained';

function roleOf(name: string): Role {
  const tx = running.value;

  if (tx?.exiting.has(name)) return 'exiting';

  if (tx?.entering.has(name)) return 'entering';

  if (tx?.retained.has(name)) return 'retained';

  if (!onPath.has(name)) return 'inactive';

  return name === current.value ? 'current' : 'ancestor';
}

const LOCK_BODY = `M${GATE.x + 9} ${GATE.y + 9}h9v7h-9z`;

const lockPath = () =>
  `${LOCK_BODY} M${GATE.x + 11} ${GATE.y + 9}v-2.5a2.5 2.5 0 0 1 5 0${authed.value ? '' : 'v2.5'}`;

// Motion and lifetime

let reduced = false;

let disposed = false;

const timers = new Set<ReturnType<typeof setTimeout>>();

function later(ms: number, run: () => void) {
  const timer = setTimeout(() => {
    timers.delete(timer);
    run();
  }, ms);

  timers.add(timer);
}

// Reduced motion lands every step at once; an unmounted Map never resumes.
function wait(ms: number): Promise<void> {
  if (disposed) return new Promise(() => {});

  if (reduced) return Promise.resolve();

  return new Promise((resolve) => later(ms, resolve));
}

const frames = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );

// Views

async function addView(name: string) {
  const view: LiveView = {
    key: viewKey++,
    name,
    phase: reduced ? 'in' : 'enter',
  };

  views.push(view);

  if (reduced) return;

  await frames();

  const live = views.find((each) => each.key === view.key);

  if (live) live.phase = 'in';
}

async function removeView() {
  const view = views.at(-1);

  if (!view || views.length < 2) return;

  view.phase = 'leave';
  await wait(180);

  const index = views.findIndex((each) => each.key === view.key);

  if (index > 0) views.splice(index, 1);
}

// A colour held for a moment, not motion, so reduced motion keeps it.
function flash(set: Set<string>, name: string, ms: number) {
  set.add(name);
  later(ms, () => set.delete(name));
}

// Edges: the transition's own, and for a redirect a dashed one from its origin, routed by the devtools' route().

const SVG = 'http://www.w3.org/2000/svg';

function svg(
  tag: string,
  attrs: Record<string, string | number>,
  parent: Element,
) {
  const el = document.createElementNS(SVG, tag);

  for (const [name, value] of Object.entries(attrs))
    el.setAttribute(name, String(value));

  parent.append(el);

  return el;
}

const traffic = new Map<string, number>();

let edges: Element[] = [];

let edgeSeq = 0;

const edgeId = `sample-app-map-edge-${Math.random().toString(36).slice(2, 8)}`;

function withdrawEdges() {
  for (const edge of edges) {
    edge.classList.add('leaving');
    later(reduced ? 0 : 170, () => edge.remove());
  }

  edges = [];
}

interface Want {
  from: string;
  to: string;
  redirect: boolean;
}

function drawEdges(
  from: string,
  to: string,
  origin?: { from: string; to: string },
) {
  withdrawEdges();

  const wants: Want[] = [
    ...(origin ? [{ ...origin, redirect: true }] : []),
    { from, to, redirect: false },
  ].filter((want) => RECTS[want.from] && RECTS[want.to]);

  const boxes = BOXES.map(({ name, rect }) => ({
    id: name,
    parent: parentOf(name) || null,
    rect,
    head: HEAD,
  }));

  const routed = route(
    boxes,
    wants.map((want, index) => ({
      id: `tx${index}`,
      from: want.from,
      to: want.to,
      width: want.redirect ? 2 : 1.5,
    })),
    { radius: 4 },
  );

  routed.forEach((each, index) => drawEdge(each, wants[index]));
}

// The longest segment's middle, where a count chip sits.
function chipAt(points: Routed['points']) {
  let best = 0;
  let at = points[0];

  for (let i = 1; i < points.length; i++) {
    const p = points[i - 1];
    const q = points[i];
    const length = Math.hypot(q.x - p.x, q.y - p.y);

    if (length > best) {
      best = length;
      at = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    }
  }

  return at;
}

function drawEdge(routed: Routed, { from, to, redirect }: Want) {
  const layer = edgeLayer.value;

  if (!layer) return;

  const key = `${from}>${to}`;
  const count = (traffic.get(key) ?? 0) + 1;
  traffic.set(key, count);

  const id = `${edgeId}-${++edgeSeq}`;

  const group = svg(
    'g',
    { class: redirect ? 'nedge edge-redirect' : 'nedge running' },
    layer,
  );

  const mask = svg(
    'mask',
    {
      id,
      maskUnits: 'userSpaceOnUse',
      x: -24,
      y: -24,
      width: VIEW_WIDTH + 48,
      height: VIEW_HEIGHT + 48,
    },
    group,
  );

  svg(
    'path',
    {
      class: 'reveal',
      pathLength: 1,
      d: `M${routed.points.map((p) => `${p.x} ${p.y}`).join('L')}`,
    },
    mask,
  );

  const inner = svg('g', { mask: `url(#${id})` }, group);
  svg('path', { class: 'halo', d: routed.d }, inner);
  svg('path', { class: 'line', d: routed.d }, inner);

  for (const head of [routed.head, ...(routed.tail ? [routed.tail] : [])])
    svg(
      'path',
      {
        class: 'head',
        transform: `translate(${head.x} ${head.y}) rotate(${head.angle})`,
        d: redirect ? 'M-6.5 -3.5L0 0L-6.5 3.5' : 'M0 0L-7 -3.5V3.5z',
      },
      inner,
    );

  for (const cap of routed.caps)
    svg(
      'path',
      {
        class: 'cap',
        d: cap.upright
          ? `M${cap.x} ${cap.y - 4}v8`
          : `M${cap.x - 4} ${cap.y}h8`,
      },
      inner,
    );

  if (count > 1 && routed.points.length > 1) {
    const at = chipAt(routed.points);
    const chip = svg('g', { class: 'chip' }, group);
    const width = 10 + String(count).length * 7;
    svg(
      'rect',
      { x: at.x - width / 2, y: at.y - 8, width, height: 16, rx: 3 },
      chip,
    );
    svg('text', { x: at.x, y: at.y }, chip).textContent = String(count);
  }

  edges.push(group);
}

function settle() {
  for (const edge of edges) edge.classList.remove('running');
  running.value = undefined;
}

// The simulated router: onBefore → onStart → uiCanExit → eager resolves → exit (leaf up) → retain → enter (root down) → onSuccess.
// A newer request supersedes the running one until it starts exiting.

let transitionId = 0;

let pending: string | undefined;

let busy = false;

const dirty = new Set<string>();

function request(to: string) {
  pending = to;

  if (!busy) void pump();
}

async function pump() {
  busy = true;

  while (pending !== undefined && !disposed) {
    const to = pending;
    pending = undefined;
    await run(to);
  }

  busy = false;
}

// The sample app's requiresAuth hook: a signed-out entry into the gate redirects to login, keeping the URL (location: false).
async function redirect(from: string, to: string) {
  const id = ++transitionId;
  log(
    `#${id} onBefore requiresAuth(${shortName(to)}) → redirect login`,
    'warn',
  );
  announce(`${to} requires sign-in: redirected to login, with the URL kept.`);

  if (!reduced) {
    bounce.value = true;
    later(500, () => (bounce.value = false));
  }

  // Already at login: nothing to enter, so sign in from here and carry on.
  if (from === 'login') {
    await signIn(to);

    return;
  }

  await run('login', { from, to });
}

// uiCanExit on unsaved edits blocks the transition once, then the edits are saved.
async function blocked(id: number, exiting: string[]) {
  const name = exiting.find(
    (state) => STATES[state].canExit && dirty.has(state),
  );

  if (!name) return false;

  flash(rejected, name, 500);
  log(`#${id} uiCanExit(${shortName(name)}) → false: aborted`, 'err');
  announce(
    `uiCanExit blocked leaving ${name}. Its edits are now saved, so the next attempt goes through.`,
  );
  settle();
  await wait(700);
  withdrawEdges();
  dirty.delete(name);
  log(`   ${shortName(name)}: edits saved`, 'warn');

  return true;
}

// Eager resolves, one entering state at a time; false when a newer request superseded this one.
async function resolveAll(id: number, entering: string[]) {
  for (const name of entering) {
    const resolve = STATES[name].resolve;

    if (!resolve) continue;

    if (!reduced) resolving.add(name);

    await wait(Math.round(160 + Math.random() * 380));
    resolving.delete(name);

    if (pending !== undefined) {
      log(`#${id} superseded by #${transitionId + 1}`, 'warn');
      settle();
      withdrawEdges();

      return false;
    }

    log(`#${id} resolve ${resolve} ✓`);
  }

  return true;
}

async function exitAll(id: number, exiting: string[], retained: string[]) {
  for (const name of exiting) {
    await wait(140);
    current.value = parentOf(name) ?? '';
    onPath.delete(name);
    await removeView();
  }

  if (exiting.length)
    log(`#${id} onExit   ${exiting.map(shortName).join(', ')}`);

  if (retained.length)
    log(`#${id} onRetain ${retained.map(shortName).join(', ')}`);
}

async function enterAll(id: number, entering: string[]) {
  for (const name of entering) {
    await wait(140);
    current.value = name;
    onPath.add(name);
    void addView(name);

    if (STATES[name].canExit) dirty.add(name);
  }

  if (entering.length)
    log(`#${id} onEnter  ${entering.map(shortName).join(', ')}`);
}

// After sign-in the app returns to the state the redirect kept.
async function signIn(returnTo: string) {
  await wait(1100);

  if (pending !== undefined) return;

  authed.value = true;
  log('   login: signed in ✓', 'ok');
  pending = returnTo;
}

// Exiting leaf first, entering root first, as the router orders them.
function treeChanges(from: string, to: string) {
  const fromPath = pathOf(from);
  const toPath = pathOf(to);
  let common = 0;

  while (fromPath[common] !== undefined && fromPath[common] === toPath[common])
    common++;

  return {
    exiting: fromPath.slice(common).reverse(),
    entering: toPath.slice(common),
    retained: fromPath.slice(1, common),
  };
}

// A redirected transition keeps the URL that was asked for.
function succeed(id: number, to: string, redirected: boolean) {
  if (redirected) {
    log(`#${id} onSuccess ${url.value} (url kept)`, 'ok');

    return;
  }

  url.value = urlOf(to);
  log(`#${id} onSuccess ${url.value}`, 'ok');
  announce(`Now at ${to}, ${url.value}.`);
}

async function run(to: string, origin?: { from: string; to: string }) {
  const from = current.value;

  if (to === from) return;

  if (!authed.value && isGuarded(to)) return redirect(from, to);

  const id = ++transitionId;
  const { exiting, entering, retained } = treeChanges(from, to);

  // Reduced motion skips the entering, exiting and retained roles: the boxes change once, at the end.
  if (!reduced)
    running.value = {
      exiting: new Set(exiting),
      entering: new Set(entering),
      retained: new Set(retained),
    };

  drawEdges(from, to, origin);
  log(
    `#${id} onStart  ${from} → ${to}${origin ? ` (redirected from #${id - 1})` : ''}`,
    'start',
  );
  // The edge draws in after the boxes settle.
  await wait(440);

  if (await blocked(id, exiting)) return;

  if (!(await resolveAll(id, entering))) return;

  await exitAll(id, exiting, retained);
  await enterAll(id, entering);
  current.value = to;
  settle();

  succeed(id, to, origin !== undefined);

  if (to === 'login' && !authed.value)
    await signIn(origin?.to ?? INITIAL_STATE);
}

// Autoplay: a random state now and then, sometimes the one uiCanExit guards, and an occasional sign-out.

const AUTOPLAY_MS = 2700;

const MANUAL_HOLD_MS = 9000;

let manualUntil = 0;

const TARGETS = BOXES.map(({ name }) => name);

function autoplay() {
  later(AUTOPLAY_MS, autoplay);

  const idle =
    paused.value ||
    reduced ||
    document.hidden ||
    !visible ||
    busy ||
    performance.now() < manualUntil;

  if (idle) return;

  if (authed.value && Math.random() < 0.18) {
    authed.value = false;
    log('   signed out', 'warn');

    if (isGuarded(current.value)) request(INITIAL_STATE);

    return;
  }

  const pool = TARGETS.filter((name) => name !== current.value);
  const draft = pool.find((name) => STATES[name].canExit);

  request(
    Math.random() < 0.2 && draft
      ? draft
      : pool[Math.floor(Math.random() * pool.length)],
  );
}

function activate(name: string) {
  manualUntil = performance.now() + MANUAL_HOLD_MS;
  request(name);
}

let motion: MediaQueryList | undefined;

const onMotion = () => (reduced = motion?.matches ?? false);

let observer: IntersectionObserver | undefined;

onMounted(() => {
  motion = matchMedia('(prefers-reduced-motion: reduce)');
  onMotion();
  motion.addEventListener('change', onMotion);

  observer = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
  });

  if (figure.value) observer.observe(figure.value);
  later(1800, autoplay);
});

onBeforeUnmount(() => {
  disposed = true;
  motion?.removeEventListener('change', onMotion);
  observer?.disconnect();

  for (const timer of timers) clearTimeout(timer);
  timers.clear();
});
</script>

<template>
  <figure ref="figure" class="sample-app-map" :class="{ tx: running }">
    <div class="stage">
      <div class="bar">
        <div class="url" aria-hidden="true">
          <span class="dots">●●●</span
          ><span class="host">lit-ui-router.dev/app</span><b>{{ url }}</b>
        </div>
        <button
          class="pause"
          type="button"
          :aria-pressed="paused"
          @click="paused = !paused"
        >
          Pause motion
        </button>
      </div>
      <div class="scroller">
        <svg
          class="tree"
          :viewBox="`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`"
          :style="{ minInlineSize: `${VIEW_WIDTH}px` }"
          role="group"
          aria-label="Sample app states. Activate a state to transition to it."
        >
          <g class="gate" :class="{ open: authed, bounce }">
            <rect
              :x="GATE.x + 0.5"
              :y="GATE.y + 0.5"
              :width="GATE.width - 1"
              :height="GATE.height - 1"
              rx="6"
            />
            <path class="lock" :d="lockPath()" />
            <text :x="GATE.x + 24" :y="GATE.y + 12.5">data.requiresAuth</text>
            <text
              :x="GATE.x + GATE.width - 10"
              :y="GATE.y + 12.5"
              text-anchor="end"
            >
              {{ authed ? 'signed in' : 'signed out' }}
            </text>
          </g>
          <g
            v-for="box in BOXES"
            :key="box.name"
            class="box"
            :class="[
              `depth-${box.depth}`,
              `role-${roleOf(box.name)}`,
              {
                gatekeeper: box.name === 'login',
                resolving: resolving.has(box.name),
                rejected: rejected.has(box.name),
              },
            ]"
            tabindex="0"
            role="button"
            :aria-label="`Go to ${box.name}`"
            :aria-current="roleOf(box.name) === 'current' ? 'true' : undefined"
            @click="activate(box.name)"
            @keydown.enter.space.prevent="activate(box.name)"
          >
            <rect
              class="hit"
              :x="box.rect.x"
              :y="box.rect.y"
              :width="box.rect.width"
              :height="box.rect.height"
            />
            <rect
              class="frame"
              :x="box.rect.x + 0.5"
              :y="box.rect.y + 0.5"
              :width="box.rect.width - 1"
              :height="box.rect.height - 1"
              rx="4"
            />
            <circle
              class="glyph"
              :cx="box.rect.x + 13"
              :cy="box.rect.y + 12"
              r="4.5"
            />
            <text class="name" :x="box.rect.x + 24" :y="box.rect.y + 12.5">
              {{ shortName(box.name) }}
            </text>
          </g>
          <g ref="edgeLayer" />
        </svg>
      </div>
      <div class="views">
        <div class="stack" role="group" aria-label="Active views">
          <div
            v-for="(reserved, index) in RESERVE"
            :key="index"
            class="reserve"
            aria-hidden="true"
          >
            <SampleAppMapViews :views="reserved" name="" />
          </div>
          <SampleAppMapViews :views="drawn" name="" :solid />
        </div>
        <div class="log" aria-hidden="true">
          <div
            v-for="(line, index) in logLines"
            :key="index"
            :class="line.tone"
          >
            {{ line.text }}
          </div>
        </div>
      </div>
      <p class="visually-hidden" role="status">{{ announcement }}</p>
    </div>
    <figcaption>
      The sample app's main states, drawn in the style of the
      <a :href="withBase('/packages/ui-router-devtools')"
        ><code>ui-router-devtools</code></a
      >
      Map. The router here is simulated: it steps through the lifecycle the app
      runs, with no real transitions and no measured timings. Select a state to
      go to it.
    </figcaption>
  </figure>
</template>

<style scoped>
/* The devtools' --uird-* tokens, mapped to the site's colour roles. */
.sample-app-map {
  --uird-ink: var(--site-color-text);
  --uird-muted: var(--site-color-text-muted);
  --uird-surface: var(--site-color-surface);
  --uird-rule: var(--site-color-line);
  --uird-red: var(--vp-c-danger-1);
  --uird-active: var(--site-color-interaction);
  --uird-active-wash: var(--site-color-diagram-wash);
  --uird-font-mono: var(--vp-font-family-mono);
  --uird-ease-out: var(--ease-out);
  --uird-depth-1: var(--site-color-identity-sweep-start);
  --uird-depth-2: var(--site-color-map-depth-2);
  --uird-depth-3: var(--site-color-map-depth-3);
  --uird-exit: var(--site-color-map-exit);

  margin: var(--site-space-6) 0;
}

.stage {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--site-space-3);
  padding: var(--site-space-2);
  background: var(--site-color-surface-soft);
  border: var(--site-border-width) solid var(--uird-rule);
  border-radius: var(--site-radius-card);
  container-type: inline-size;
}

figcaption {
  margin-block-start: var(--site-space-2);
  font-size: var(--site-text-sm);
  line-height: 1.5;
  color: var(--uird-muted);
}

.bar {
  display: flex;
  gap: var(--site-space-2);
  align-items: stretch;
}

.url {
  display: flex;
  flex: 1;
  gap: var(--site-space-2);
  align-items: center;
  min-inline-size: 0;
  overflow: hidden;
  padding: 6px 10px;
  font: var(--site-text-xs) var(--uird-font-mono);
  color: var(--uird-muted);
  white-space: nowrap;
  background: var(--uird-surface);
  border: var(--site-border-width) solid var(--uird-rule);
  border-radius: var(--site-radius-control);
}

/* The path starts at a fixed place, so a new URL changes text and moves nothing. */
.url .host {
  flex: none;
}

.url b {
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 500;
  color: var(--uird-ink);
}

@container (max-width: 30rem) {
  .url .host {
    display: none;
  }
}

.url .dots {
  letter-spacing: 2px;
  color: var(--uird-rule);
}

.pause {
  flex: none;
  padding: 0 var(--site-space-3);
  font: 500 var(--site-text-xs) var(--vp-font-family-base);
  color: var(--uird-ink);
  cursor: pointer;
  background: var(--uird-surface);
  border: var(--site-border-width) solid var(--uird-rule);
  border-radius: var(--site-radius-pill);
}

.pause[aria-pressed='true'] {
  color: var(--vp-button-brand-text);
  background: var(--vp-button-brand-bg);
  border-color: transparent;
}

.pause:focus-visible {
  outline: var(--site-focus-ring-width) solid var(--site-color-interaction);
  outline-offset: var(--site-focus-ring-offset);
}

@media (hover: hover) and (pointer: fine) {
  .pause:hover {
    border-color: var(--uird-active);
  }
}

/* The Map never draws under its own size, so a state stays a 24px target: a narrow page scrolls it sideways. */
.scroller {
  overflow-x: auto;
}

/* The Map: the devtools' nested boxes, coloured by depth. */
.tree {
  display: block;
  inline-size: 100%;
  block-size: auto;
}

.box {
  cursor: pointer;
  outline: none;
}

.box.depth-1 {
  --depth: var(--uird-depth-1);
}

.box.depth-2 {
  --depth: var(--uird-depth-2);
}

.box.depth-3 {
  --depth: var(--uird-depth-3);
}

/* The frame is inset half a pixel for a crisp stroke; the target is the whole box. */
.box > .hit {
  fill: none;
  pointer-events: all;
}

.box > .frame {
  fill: var(--uird-surface);
  stroke: var(--depth);
  stroke-width: 1;
}

.box > .glyph {
  fill: none;
  stroke: var(--depth);
  stroke-width: 1.5;
}

.box > .name {
  font: 500 var(--site-text-caption) var(--uird-font-mono);
  fill: var(--uird-ink);
  dominant-baseline: central;
  pointer-events: none;
}

.box:is(.role-current, .role-ancestor) > .glyph {
  fill: var(--depth);
}

.box.role-current > .frame {
  fill: var(--uird-active-wash);
  stroke-width: 2;
}

.box.role-current > .name {
  font-weight: 700;
}

/* While a transition runs, identity colours recede and the transition's roles take over; a name keeps its text contrast. */
.tx .box.role-inactive > :is(.frame, .glyph) {
  opacity: 0.4;
}

.tx .box.role-inactive > .name {
  fill: var(--uird-muted);
}

.tx .box.role-entering > .frame {
  stroke: var(--uird-active);
  stroke-width: 2;
}

.tx .box.role-entering > .glyph {
  stroke: var(--uird-active);
}

.tx .box.role-exiting > .frame {
  stroke: var(--uird-exit);
  stroke-dasharray: 4 3;
}

.tx .box.role-exiting > .glyph {
  fill: none;
  stroke: var(--uird-exit);
}

.tx .box.role-retained > .frame {
  stroke: var(--uird-muted);
}

.box.resolving > .glyph {
  stroke: var(--uird-active);
  stroke-dasharray: 3 2;
}

.box.rejected > .frame {
  stroke: var(--uird-red);
  stroke-width: 2;
}

.box.gatekeeper > .frame {
  stroke-dasharray: none;
}

.box:focus-visible > .frame {
  stroke: var(--uird-ink);
  stroke-width: 2.5;
}

@media (hover: hover) and (pointer: fine) {
  .box:hover > .frame {
    stroke-width: 2;
  }
}

/* The requiresAuth gate: dashed while signed out, solid in the active colour once signed in. */
.gate > rect {
  fill: none;
  stroke: var(--uird-muted);
  stroke-width: 1;
  stroke-dasharray: 4 3;
}

.gate > text {
  font: 500 var(--site-text-micro) var(--uird-font-mono);
  fill: var(--uird-muted);
  dominant-baseline: central;
}

.gate > .lock {
  fill: none;
  stroke: var(--uird-muted);
  stroke-width: 1.3;
}

.gate.open > rect {
  stroke: var(--uird-active);
  stroke-dasharray: none;
}

.gate.open > text {
  fill: var(--uird-active);
}

.gate.open > .lock {
  stroke: var(--uird-active);
}

.gate.bounce > rect {
  stroke: var(--uird-exit);
  stroke-width: 2;
}

/* Edges: the devtools' .nedge, a halo under an ink line, revealed through a mask. They cross the boxes without taking their clicks. */
.tree :deep(.nedge) {
  pointer-events: none;
}

.tree :deep(.nedge) :is(.line, .halo, .cap) {
  fill: none;
  stroke: var(--uird-ink);
  stroke-width: 1.5;
}

.tree :deep(.nedge) .halo {
  stroke: var(--uird-surface);
  stroke-width: 6;
}

.tree :deep(.nedge) .head {
  fill: var(--uird-ink);
}

.tree :deep(.nedge) .reveal {
  fill: none;
  stroke: #fff;
  stroke-width: 24;
}

.tree :deep(.edge-redirect) .line {
  stroke-dasharray: 5 4;
}

.tree :deep(.edge-redirect) :is(.line, .cap) {
  stroke-width: 2;
}

.tree :deep(.edge-redirect) .head {
  fill: none;
  stroke: var(--uird-ink);
  stroke-width: 1.5;
}

.tree :deep(.chip) rect {
  fill: var(--uird-surface);
}

.tree :deep(.chip) text {
  font: 500 var(--site-text-caption) var(--uird-font-mono);
  font-variant-numeric: tabular-nums;
  fill: var(--uird-ink);
  dominant-baseline: central;
  text-anchor: middle;
}

@media (prefers-reduced-motion: no-preference) {
  .box > .frame {
    transition:
      opacity var(--site-duration-base) var(--ease-out),
      stroke var(--site-duration-base) var(--ease-out),
      fill var(--site-duration-base) var(--ease-out);
  }

  .box > .glyph {
    transition:
      opacity var(--site-duration-base) var(--ease-out),
      fill var(--site-duration-base) var(--ease-out),
      stroke var(--site-duration-base) var(--ease-out);
  }

  .box > .name {
    transition: fill var(--site-duration-base) var(--ease-out);
  }

  .box.resolving > .glyph {
    animation: march 0.5s linear infinite;
  }

  .gate > rect {
    transition:
      stroke var(--site-duration-slow) var(--ease-out),
      stroke-width var(--site-duration-base) var(--ease-out);
  }

  .gate > :is(text, .lock) {
    transition:
      fill var(--site-duration-slow) var(--ease-out),
      stroke var(--site-duration-slow) var(--ease-out);
  }

  .tree :deep(.nedge) .reveal {
    stroke-dasharray: 1;
    animation: draw 240ms var(--ease-out) 200ms backwards;
  }

  .tree :deep(.nedge.leaving) .reveal {
    animation: withdraw 160ms var(--ease-out) forwards;
  }

  .tree :deep(.nedge.running) .line {
    stroke-dasharray: 6 4;
    animation: march-edge 0.5s linear infinite;
  }

  .tree :deep(.chip) {
    animation: fade-in 160ms var(--ease-out) 400ms backwards;
  }
}

@keyframes march {
  to {
    stroke-dashoffset: -14;
  }
}

@keyframes draw {
  from {
    stroke-dashoffset: 1;
  }
}

@keyframes withdraw {
  to {
    stroke-dashoffset: -1;
  }
}

@keyframes march-edge {
  to {
    stroke-dashoffset: -10;
  }
}

@keyframes fade-in {
  from {
    opacity: 0;
  }
}

/* Views beside the log: the views reserve the tallest state's height, and the log takes its height from the row. */
.views {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--site-space-3);
  align-items: stretch;
}

/* Side by side only where a column holds the longest view label. */
@container (max-width: 41rem) {
  .views {
    grid-template-columns: minmax(0, 1fr);
  }
}

.stack {
  display: grid;
  min-inline-size: 0;
}

.stack > * {
  grid-area: 1 / 1;
}

.reserve {
  display: grid;
  min-inline-size: 0;
  visibility: hidden;
}

.log {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  min-inline-size: 0;

  /* Room for all seven rows where the views panel doesn't set the height. */
  min-block-size: calc(7lh + 12px + 2 * var(--site-border-width));
  overflow: hidden;
  padding: 6px var(--site-space-2);
  font: var(--site-text-caption) / 1.55 var(--uird-font-mono);
  color: var(--uird-muted);
  background: var(--uird-surface);
  border: var(--site-border-width) solid var(--uird-rule);
  border-radius: var(--site-radius-control);
  contain: size;
}

.log > div {
  flex: none;
  min-block-size: 1lh;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.log .start {
  color: var(--uird-ink);
}

.log .ok {
  color: var(--uird-active);
}

.log .err {
  color: var(--uird-red);
}

.log .warn {
  color: var(--site-color-map-caution);
}
</style>
