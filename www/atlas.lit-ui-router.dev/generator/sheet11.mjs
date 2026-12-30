import { readFileSync } from 'node:fs';
import { BRIDGE } from './bridge.mjs';
import { defs } from './chrome.mjs';
import { txt, isoBlock, isoPt, keyRow, npmUrl, schedule, leader } from './helpers.mjs';
import { assertPlots } from './iso-hidden.mjs';
import { COMPILE_TIME } from './sheet2.mjs';

const P = 's11';
const OX = 480, OY = 195;

// ---- census: every byte on this sheet comes from www/atlas.lit-ui-router.dev/data/census-doors.json ----
// The plate is the checked-in snapshot census-doors.mjs writes: every exported
// entry of every publishable package bundled ALONE with rolldown — minified,
// declared deps + peers external — the price a consumer pays at that door, and
// exactly the <pkg>-<label>-esm series the repo uploads to codecov.
// Sheet 10's plate supplies the one buyer's-receipt figure quoted in the notes.
const PLATE = JSON.parse(readFileSync(new URL('../data/census-doors.json', import.meta.url), 'utf8'));
const BUNDLE = JSON.parse(readFileSync(new URL('../data/census-bundle.json', import.meta.url), 'utf8'));
// what npm serves the ssr quarter under is read off the registry plate, and the
// repo's own version off census-files.json, never typed
const NPM = JSON.parse(readFileSync(new URL('../data/census-npm.json', import.meta.url), 'utf8'));
const FILES = JSON.parse(readFileSync(new URL('../data/census-files.json', import.meta.url), 'utf8'));
const vkey = (v) => { const [core, pre] = v.split('-'); return [...core.split('.').map(Number), pre ? 0 : 1]; };
const ahead = (a, b) => { const x = vkey(a), y = vkey(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
const SSR_NPM = NPM.rows.find((r) => r.name === 'lit-ui-router-ssr');
const SSR_REPO = FILES.members.find((m) => m.name === 'lit-ui-router-ssr')?.version;
if (!SSR_NPM || !SSR_REPO) throw new Error('sheet 11: census-npm.json or census-files.json has no lit-ui-router-ssr');
if (SSR_NPM.tags?.rc && ahead(SSR_NPM.tags.rc, SSR_NPM.version)) throw new Error('sheet 11: census-npm.json leads lit-ui-router-ssr with an rc, and the ssr paragraph says latest serves its newest work');
if (SSR_NPM.version !== SSR_REPO) throw new Error(`sheet 11: npm serves lit-ui-router-ssr ${SSR_NPM.version} under latest, and the ssr paragraph says that is the ref's ${SSR_REPO}`);
// the notes quote latest for every quarter, so no rc may lead one
const RC_LED = NPM.rows.filter((r) => r.tags?.rc && ahead(r.tags.rc, r.version) && PLATE.rows.some((d) => d.pkg === r.name));
if (RC_LED.length) throw new Error(`sheet 11: the notes quote latest for every quarter, but census-npm.json leads [${RC_LED.map((r) => r.name)}] with an rc`);
// what npm serves a quarter under latest, checked against the version its package.json carries at the ref
const latest = (name) => {
  const r = NPM.rows.find((x) => x.name === name);
  const repo = FILES.members.find((m) => m.name === name)?.version;
  if (!r || r.version !== repo) throw new Error(`sheet 11: npm serves ${name} ${r?.version} under latest, and the notes say that is the ref's ${repo}`);
  return r.version;
};
// a package's registry page; the name is checked against the registry plate first
const npmLink = (name, text = `<code>${name}</code>`) => {
  if (!NPM.rows.some((r) => r.name === name)) throw new Error(`census-npm.json: no row named ${name}`);
  return `<a href="${npmUrl(name)}">${text}</a>`;
};
// the homes the notes name beyond the registry
const HOME = {
  repo: 'https://github.com/simshanith/lit-ui-router',
  rolldown: 'https://rolldown.rs',
  codecov: 'https://docs.codecov.com/docs/javascript-bundle-analysis',
  hono: 'https://hono.dev',
  fetch: 'https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API',
  vite: 'https://vite.dev',
  connect: 'https://github.com/senchalabs/connect',
  eslint: 'https://eslint.org',
  jsPlugins: 'https://oxc.rs/docs/guide/usage/linter/js-plugins',
};
const door = (pkg, name) => {
  const d = PLATE.rows.find((x) => x.pkg === pkg && x.door === name);
  if (!d) throw new Error(`census-doors.json: no ${pkg} door ${name}`);
  return d;
};
const group = (name) => {
  const g = BUNDLE.rows.find((x) => x.group === name);
  if (!g) throw new Error(`census-bundle.json: no row for group ${name}`);
  return g;
};
const BASIS = `counted at ${PLATE.ref} @ ${PLATE.sha} (${PLATE.commitDate.slice(0, 10)})`;
const DOOR_N = PLATE.rows.length;
const PKG_N = new Set(PLATE.rows.map((r) => r.pkg)).size;

// Footprint ∝ √min bytes; height: the smallest round step of gz bytes per px at which the tallest door stands within DOOR_MAX
const SIDE = (m) => Math.max(12, 0.35 * Math.sqrt(m));
const DOOR_MAX = 420;
const GZ_STEPS = [40, 50, 60, 80, 100, 120, 150, 200, 250, 300, 400, 500];
const TALLEST_GZ = Math.max(...PLATE.rows.map((r) => r.gz));
const GZ_PER_PX = GZ_STEPS.find((b) => TALLEST_GZ / b <= DOOR_MAX);
if (!GZ_PER_PX) throw new Error(`sheet 11: no height step in ${GZ_STEPS.join(', ')} gz bytes per px stands ${TALLEST_GZ} gzipped bytes within ${DOOR_MAX} px — extend the list`);
const HT = (gz) => Math.max(6, gz / GZ_PER_PX);

// Manual drawing order — quarter by quarter, tall doors in back; badge numbers
// follow it, so it is kept by hand and the lint plugin's door sits last.
const ORDER = [
  ['lit-ui-router', '.'],
  ['lit-ui-router', './pure'],
  ['lit-ui-router', './register'],
  ['lit-ui-router', './ui-router.register'],
  ['lit-ui-router', './ui-view.register'],
  ['lit-ui-router', './context'],
  ['lit-ui-router', './view'],
  ['lit-ui-router', './runtime'],
  ['lit-ui-router', './runtime/pure'],
  ['lit-ui-router', './runtime/types'],
  ['lit-ui-router', './runtime/tag-map'],
  ['lit-ui-router-effect', '.'],
  ['lit-ui-router-mobx', '.'],
  ['lit-ui-router-signals', '.'],
  ['lit-ui-router-ssr', '.'],
  ['lit-ui-router-ssr', './client'],
  ['lit-ui-router-ssr', './register'],
  ['lit-ui-router-ssr', './testing'],
  ['lit-ui-router-ssr', './vite'],
  ['ui-router-navigation-location-plugin', '.'],
  ['ui-router-navigation-location-plugin', './rollback'],
  ['ui-router-server', '.'],
  ['ui-router-server', './redirects'],
  ['ui-router-server', './url-matcher'],
  ['ui-router-server', './hono'],
  ['ui-router-server', './fetch'],
  ['ui-router-server', './vite'],
  ['ui-router-server', './connect'],
  ['ui-router-server', './headless'],
  ['ui-router-server', './location'],
  ['ui-router-server', './url-config'],
  ['ui-router-server', './ssr'],
  ['ui-router-server', './ssr/client'],
  ['ui-router-server', './prerender'],
  ['ui-router-server', './strategies/simulate'],
  ['ui-router-server', './strategies/simulate-router'],
  ['ui-router-server', './url-pattern'],
  ['ui-router-server', './url-pattern/client'],
  ['ui-router-server', './url-pattern/server'],
  ['ui-router-effect', '.'],
  ['ui-router-signals', '.'],
  ['ui-router-mobx', '.'],
  ['ui-router-registry', '.'],
  ['ui-router-registry', './effect'],
  ['ui-router-registry', './mobx'],
  ['ui-router-registry', './signals'],
  ['ui-router-registry', './runtime'],
  ['ui-router-devtools', './plugin'],
  ['ui-router-devtools', './lazy'],
  ['ui-router-devtools', './define'],
  ['ui-router-devtools', './map'],
  ['ui-router-devtools', '.'],
  ['ui-router-devtools', './console'],
  ['ui-router-devtools', './performance'],
  ['ui-router-devtools', './lit-ui-router'],
  ['ui-router-devtools', './testing'],
  ['ui-router-devtools', './tokens'],
  ['ui-router-otel', '.'],
  ['ui-router-runtime', './compat'],
  ['ui-router-runtime', '.'],
  ['ui-router-runtime', './resolves'],
  ['ui-router-runtime', './url-rules'],
  ['ui-router-runtime', './custom-url-matchers'],
  ['ui-router-runtime', './lazy-load'],
  ['ui-router-runtime', './location/navigation'],
  ['ui-router-runtime', './location/navigation-precommit'],
  ['ui-router-runtime', './location/hash-navigation'],
  ['ui-router-runtime', './location/push-state'],
  ['ui-router-runtime', './location/hash'],
  ['ui-router-runtime', './location/hash-history'],
  ['ui-router-runtime', './location/memory'],
  ['ui-router-runtime', './views'],
  ['ui-router-runtime', './url-matcher'],
  ['ui-router-runtime', './on-invalid'],
  ['ui-router-runtime', './go-after-abort'],
  ['ui-router-runtime', './trace'],
  ['ui-router-runtime', './transition-status'],
  ['ui-router-runtime', './installed'],
  ['eslint-plugin-lit-ui-router', '.'],
];
// A door the plate carries but the drawing does not place is a build error.
if (ORDER.length !== DOOR_N) {
  throw new Error(`census-doors.json carries ${DOOR_N} doors; sheet 11 places ${ORDER.length}`);
}

// the registry's quarter, in the open ground north of the server storefront: its index door
// in back, the four typing doors stepping forward
const REG_X = 470, REG_Y = -330;
const DEV_X = 760, DEV_Y = -420, OTEL_X = 1180, OTEL_Y = -170;
// the runtime's quarter: the compat door in back, the resolves and url rules before it, the seven location doors east, the custom matchers west, and the small doors at the near corner
const RT_X = 1040, RT_Y = 190, RT_W = 306, RT_D = 246;
// Manual plan: one quarter per package, tall doors in back. [pkg + door → x, y]
const PLAN = {
  // set back from the plate's top edge: the bare door stands 234 px tall at this
  // ref and its badge left the viewBox from [30, 15], then from [26, 46], then at 240 px from [26, 74], then at 248 px from [26, 86]
  'lit-ui-router|.': [24, 104],
  'lit-ui-router|./pure': [106, 24],
  'lit-ui-router|./register': [188, 60],
  'lit-ui-router|./ui-router.register': [252, 92],
  'lit-ui-router|./ui-view.register': [180, 140],
  'lit-ui-router|./context': [305, 105],
  // the elements-only door in front of the register pair
  'lit-ui-router|./view': [242, 134],
  // the runtime pair behind the flagship pair, their types under both names at the quarter's edge
  'lit-ui-router|./runtime': [24, 4],
  'lit-ui-router|./runtime/pure': [196, -34],
  'lit-ui-router|./runtime/types': [300, 30],
  'lit-ui-router|./runtime/tag-map': [300, 62],
  // to the quarter's south edge: at [40, 365] its badge stood in the register note
  'lit-ui-router-effect|.': [46, 385],
  'lit-ui-router-mobx|.': [155, 310],
  // the signals binding west of the flagship's quarter, the renderer-free pair south-west under the mobx lettering
  'lit-ui-router-signals|.': [-140, 196],
  'ui-router-signals|.': [178, 494],
  'ui-router-effect|.': [200, 584],
  'ui-router-mobx|.': [345, 520],
  // five doors in the bridge quarter: the prerender index, the client and the Vite plugin in back, the
  // served <ui-view> registration and the test counter in front
  'lit-ui-router-ssr|.': [586, 262],
  'lit-ui-router-ssr|./client': [627, 262],
  'lit-ui-router-ssr|./register': [646, 309],
  'lit-ui-router-ssr|./testing': [600, 306],
  'lit-ui-router-ssr|./vite': [676, 262],
  'ui-router-navigation-location-plugin|.': [450, 370],
  'ui-router-navigation-location-plugin|./rollback': [520, 375],
  'ui-router-server|.': [425, 15],
  'ui-router-server|./redirects': [488, 40],
  'ui-router-server|./url-matcher': [565, 70],
  'ui-router-server|./hono': [640, 95],
  'ui-router-server|./fetch': [445, 120],
  'ui-router-server|./vite': [510, 140],
  'ui-router-server|./connect': [575, 160],
  'ui-router-server|./headless': [645, 180],
  'ui-router-server|./location': [690, 187],
  'ui-router-server|./url-config': [705, 60],
  // the renderer-free ssr pair on the quarter's east edge, between the url config and the location door
  'ui-router-server|./ssr': [690, 100],
  'ui-router-server|./ssr/client': [705, 140],
  // the prerender loop in back, east of the redirects and north of the matcher
  'ui-router-server|./prerender': [540, 4],
  // the simulate strategy and the URLPattern trio in a row along the storefront's north edge, the north tip left clear for the quarter's lettering
  'ui-router-server|./strategies/simulate': [540, -85],
  // the caller-built strategy in front of it, east of the prerender loop's back corner
  'ui-router-server|./strategies/simulate-router': [590, -40],
  'ui-router-server|./url-pattern': [605, -85],
  'ui-router-server|./url-pattern/client': [633, -85],
  'ui-router-server|./url-pattern/server': [670, -85],
  // the instruments east of the storefront: the devtools' three panel doors in an L, its seven other doors in the L's corner,
  // the otel reporter's one door in front
  'ui-router-devtools|./plugin': [DEV_X, DEV_Y],
  'ui-router-devtools|./lazy': [DEV_X + 162, DEV_Y],
  'ui-router-devtools|./define': [DEV_X, DEV_Y + 162],
  'ui-router-devtools|.': [DEV_X + 238, DEV_Y + 168],
  'ui-router-devtools|./console': [DEV_X + 168, DEV_Y + 240],
  'ui-router-devtools|./performance': [DEV_X + 206, DEV_Y + 240],
  'ui-router-devtools|./lit-ui-router': [DEV_X + 246, DEV_Y + 230],
  'ui-router-devtools|./testing': [DEV_X + 280, DEV_Y + 222],
  'ui-router-devtools|./tokens': [DEV_X + 294, DEV_Y + 176],
  'ui-router-devtools|./map': [DEV_X + 168, DEV_Y + 168],
  'ui-router-otel|.': [OTEL_X, OTEL_Y],
  'ui-router-runtime|./compat': [RT_X, RT_Y],
  'ui-router-runtime|.': [RT_X + 105, RT_Y],
  'ui-router-runtime|./resolves': [RT_X, RT_Y + 108],
  'ui-router-runtime|./url-rules': [RT_X + 78, RT_Y + 116],
  'ui-router-runtime|./location/navigation': [RT_X + 180, RT_Y],
  'ui-router-runtime|./location/push-state': [RT_X + 180, RT_Y + 52],
  'ui-router-runtime|./location/hash': [RT_X + 226, RT_Y + 52],
  'ui-router-runtime|./location/hash-history': [RT_X + 272, RT_Y + 52],
  'ui-router-runtime|./location/hash-navigation': [RT_X + 226, RT_Y],
  'ui-router-runtime|./location/navigation-precommit': [RT_X + 272, RT_Y + 6],
  'ui-router-runtime|./location/memory': [RT_X + 240, RT_Y + 104],
  'ui-router-runtime|./views': [RT_X + 146, RT_Y + 104],
  'ui-router-runtime|./url-matcher': [RT_X + 192, RT_Y + 104],
  'ui-router-runtime|./on-invalid': [RT_X + 146, RT_Y + 150],
  'ui-router-runtime|./trace': [RT_X + 192, RT_Y + 150],
  'ui-router-runtime|./custom-url-matchers': [RT_X + 10, RT_Y + 186],
  'ui-router-runtime|./lazy-load': [RT_X + 276, RT_Y + 104],
  'ui-router-runtime|./transition-status': [RT_X + 240, RT_Y + 152],
  'ui-router-runtime|./installed': [RT_X + 276, RT_Y + 152],
  'ui-router-runtime|./go-after-abort': [RT_X + 258, RT_Y + 152],
  // recentred in its quarter: the door grew 9.7 → 16.9 KB min at the 1.14.1 ref and
  // its old lot pushed the block's base through the quarter's south-east dashes
  'eslint-plugin-lit-ui-router|.': [313, 248],
  'ui-router-registry|.': [REG_X, REG_Y],
  'ui-router-registry|./effect': [REG_X + 40, REG_Y],
  'ui-router-registry|./mobx': [REG_X, REG_Y + 40],
  'ui-router-registry|./signals': [REG_X + 40, REG_Y + 40],
  'ui-router-registry|./runtime': [REG_X + 20, REG_Y + 80],
};

const all = ORDER.map(([pkg, name], i) => {
  const d = door(pkg, name);
  const [x, y] = PLAN[`${pkg}|${name}`];
  return { pkg, door: name, m: d.min, gz: d.gz, x, y, s: SIDE(d.min), h: HT(d.gz), n: i + 1 };
});
const at = (pkg, name) => all.find((r) => r.pkg === pkg && r.door === name);
// hand PLAN, data-driven sides: the quarters may not ship overlapped
assertPlots('sheet 11', all.map(({ n, pkg, door: entry, x, y, s }) => ({ n, name: `${pkg} ${entry}`, part: 'door', x, y, w: s, d: s })));

const bodies = all
  .slice()
  .sort((a, b) => (a.x + a.y + a.s) - (b.x + b.y + b.s))
  .map(({ pkg, x, y, s, h, n }) => {
    const accent = pkg === 'lit-ui-router';
    const blk = isoBlock(P, OX, OY, x, y, s, s, h, { capCls: accent ? 'fa' : 'fp' });
    const [bx, by] = isoPt(OX, OY, x + s / 2, y, h);
    return `${blk}
<circle cx="${bx.toFixed(1)}" cy="${(by - 14).toFixed(1)}" r="9" class="${accent ? 'ska fp' : 'sk fp'}"/>
${txt(bx.toFixed(1), (by - 10.6).toFixed(1), String(n), 'lbls', 'middle')}`;
  })
  .join('\n');

function quarter(x1, y1, x2, y2, label, lx, ly, anchor = 'start') {
  const pts = [[x1, y1], [x2, y1], [x2, y2], [x1, y2]]
    .map(([px, py]) => isoPt(OX, OY, px, py).map((v) => v.toFixed(1)).join(','))
    .join(' ');
  return `<polygon points="${pts}" class="skf fnone" stroke-dasharray="5 4"/>
${txt(lx, ly, label, 'lblf', anchor)}`;
}

const fmt = (v) => v.toLocaleString('en-US');
const WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const word = (n) => { if (!WORD[n]) throw new Error(`sheet 11: no number word for ${n} — extend WORD`); return WORD[n]; };
const Cap = (w) => w[0].toUpperCase() + w.slice(1);
const listOf = (xs) => (xs.length < 2 ? xs.join('') : xs.length === 2 ? `${xs[0]} and ${xs[1]}` : `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}`);
const doorsOf = (pkg) => `${word(PLATE.rows.filter((r) => r.pkg === pkg).length)} doors`;

// ---- the readings the callouts and prose quote, all derived from the plate ----
const FLAG = at('lit-ui-router', '.');
const PURE = at('lit-ui-router', './pure');
const UMB = at('lit-ui-router', './register');
const EL1 = at('lit-ui-router', './ui-router.register');
const EL2 = at('lit-ui-router', './ui-view.register');
const SRV = at('ui-router-server', '.');
const SIM = at('ui-router-server', './headless');
const MOBX = at('lit-ui-router-mobx', '.');
const EFF = at('lit-ui-router-effect', '.');
const SSR = at('lit-ui-router-ssr', '.');
const SSR_CLIENT = at('lit-ui-router-ssr', './client');
const SSR_REG = at('lit-ui-router-ssr', './register');
const SSR_TEST = at('lit-ui-router-ssr', './testing');
const SSR_VITE = at('lit-ui-router-ssr', './vite');
const SSR_DOORS = all.filter((r) => r.pkg === 'lit-ui-router-ssr');
if (SSR_DOORS.length !== 5) throw new Error(`sheet 11: the ssr paragraph tells five doors, and the plate carries ${SSR_DOORS.length}`);
const NAV = at('ui-router-navigation-location-plugin', '.');
const LINT = at('eslint-plugin-lit-ui-router', '.');
const REG = at('ui-router-registry', '.');
// the registry's doors: the notes price them as one empty emit, door for door
const REG_DOORS = all.filter((r) => r.pkg === 'ui-router-registry');
if (REG_DOORS.some((r) => r.m !== REG.m || r.gz !== REG.gz)) throw new Error(`sheet 11: the notes price the registry's ${REG_DOORS.length} doors alike, and the plate prices them [${REG_DOORS.map((r) => `${r.door} ${r.m}/${r.gz}`)}]`);
const REG_ADAPT = REG_DOORS.filter((r) => r !== REG && r.door !== './runtime');
if (REG_ADAPT.map((r) => r.door).join() !== './effect,./mobx,./signals' || REG_DOORS.length !== 5) throw new Error(`sheet 11: the notes tell the registry's index, three adapter doors, and ./runtime, and the plate carries [${REG_DOORS.map((r) => r.door)}]`);
// the doors no browser opens: the compile-time packages' types and lint, and the flagship's runtime types under both names, whose emits are empty
const TAGS = ['./runtime/types', './runtime/tag-map'].map((d) => at('lit-ui-router', d));
const COMPILED = all.filter((r) => TAGS.includes(r) || COMPILE_TIME.some((c) => c.name === r.pkg));
if (all.some((r) => (r.m === 0) !== (TAGS.includes(r) || r.pkg === 'ui-router-registry'))) throw new Error(`sheet 11: the notes name the registry\'s doors and the runtime types as the empty emits, and the plate\'s are [${all.filter((r) => r.m === 0).map((r) => `${r.pkg} ${r.door}`)}]`);
const COMPILED_PKGS = [...new Set(COMPILED.filter((r) => !TAGS.includes(r)).map((r) => r.pkg))];
if (COMPILED_PKGS.join() !== 'ui-router-registry,eslint-plugin-lit-ui-router') throw new Error(`sheet 11: the notes name the registry's door and the lint plugin's as the compile-time doors, and the sheet draws [${COMPILED.map((r) => `${r.pkg} ${r.door}`)}]`);
const REG_COST = FLAG.gz - PURE.gz;
const LINT_SHARE = Math.round((LINT.gz / FLAG.gz) * 100);
const ELEM_SUM = EL1.gz + EL2.gz;
// the footnote paragraph's two comparisons, checked against the plate
const ELEM_GAP = ELEM_SUM - UMB.gz;
const SMALL_CAP = FLAG.gz / 4;
if (!(MOBX.gz < SMALL_CAP && NAV.gz < SMALL_CAP)) throw new Error('sheet 11: the notes price mobx and the plugin under a quarter of the flagship door, and the plate does not');
if (!(EFF.gz < FLAG.gz / 2 && SSR.gz < FLAG.gz / 2)) throw new Error('sheet 11: the notes price the effect and ssr index doors under half the flagship door, and the plate does not');
const SIG = at('lit-ui-router-signals', '.');
const USG = at('ui-router-signals', '.');
const UEF = at('ui-router-effect', '.');
const UMX = at('ui-router-mobx', '.');
// the share of the flagship door all four stay under, the smallest the plate allows
const ALONE_UNDER = [[4, 'a quarter'], [3, 'a third'], [2, 'half']].find(([k]) => [SIG, USG, UEF, UMX].every((d) => d.gz < FLAG.gz / k))?.[1];
if (!ALONE_UNDER) throw new Error('sheet 11: the notes price the four one-door quarters under half the flagship door, and the plate does not');
// the notes tell every quarter once: the flagship, the storefront, a pair, the lone four, the plugins, the compile-time doors
const TOLD = {
  flagship: ['lit-ui-router'], storefront: ['ui-router-server'], pair: ['lit-ui-router-effect', 'lit-ui-router-ssr'],
  alone: ['lit-ui-router-signals', 'ui-router-signals', 'ui-router-effect', 'ui-router-mobx'], plugins: ['lit-ui-router-mobx', 'ui-router-navigation-location-plugin'],
  compiled: COMPILED_PKGS,
  instruments: ['ui-router-devtools', 'ui-router-otel'],
  runtime: ['ui-router-runtime'],
};
{
  const told = Object.values(TOLD).flat().sort(), quarters = [...new Set(all.map((r) => r.pkg))].sort();
  if (told.join() !== quarters.join()) throw new Error(`sheet 11: the notes tell the quarters [${told}], and the sheet draws [${quarters}]`);
}
const SRV_GAP = FLAG.gz - SRV.gz;
const ADAPTERS = ['./hono', './fetch', './connect'].map((d) => at('ui-router-server', d)), VITE = at('ui-router-server', './vite');
if (ADAPTERS.some((a) => a.gz >= VITE.gz)) throw new Error('sheet 11: the notes stand the Vite door over the three thin adapters, and the plate does not');
const ADAPTER_SPREAD = Math.max(...ADAPTERS.map((a) => a.gz)) - Math.min(...ADAPTERS.map((a) => a.gz));
const RECEIPT = group('lit-ui-router').estGz;
// the cheapest door, and the cheapest a browser opens, read off the plate rather than named in prose
const cheapestOf = (rows) => rows.reduce((a, r) => (r.gz < a.gz ? r : a));
const CHEAPEST = REG.gz === cheapestOf(all).gz ? REG : cheapestOf(all);
const CHEAPEST_RUN = cheapestOf(all.filter((r) => !COMPILED.includes(r)));
const EMPTY = (r) => (r.m === 0 ? ', an empty emit' : '');
// the registry paragraph calls its door the plate's cheapest and its lot the sheet's smallest
if (REG !== CHEAPEST || REG.s > Math.min(...all.map((r) => r.s)) || REG.h > Math.min(...all.map((r) => r.h))) throw new Error(`sheet 11: the notes draw the registry's door as the cheapest, at the smallest lot, and the plate's cheapest is ${CHEAPEST.pkg} ${CHEAPEST.door}`);
// the storefront's three cheapest doors, priciest first; the paragraph calls the last the storefront's cheapest
const SRV_DOORS = all.filter((r) => r.pkg === 'ui-router-server');
const SMALL = [...SRV_DOORS].sort((a, b) => a.gz - b.gz).slice(0, 3).sort((a, b) => b.gz - a.gz);
// the URLPattern trio and the simulate strategy, which the paragraph tells as one row
const URLP = ['./url-pattern', './url-pattern/client', './url-pattern/server'].map((d) => at('ui-router-server', d));
const STRAT = at('ui-router-server', './strategies/simulate'), STRAT_RT = at('ui-router-server', './strategies/simulate-router');
// the doors elsewhere that undercut the storefront's cheapest: those a browser opens, down to the cheapest, then the empty emits
const UNDER = all.filter((r) => r.pkg !== 'ui-router-server' && r.gz < SMALL.at(-1).gz && !COMPILED.includes(r));
if (!UNDER.includes(CHEAPEST_RUN)) throw new Error(`sheet 11: the storefront paragraph names the cheapest door a browser opens, and the plate's is ${CHEAPEST_RUN.pkg} ${CHEAPEST_RUN.door}`);
const underOf = (r) => `${r.pkg}’s${r.door === '.' ? '' : ` <code>${r.door}</code>`} (${r.gz})`;
const SMALL_TAIL = `the last the storefront’s cheapest—${word(UNDER.length)} other door${UNDER.length === 1 ? '' : 's'} a browser opens ${UNDER.length === 1 ? 'undercuts' : 'undercut'} it, down to ${underOf(CHEAPEST_RUN)}`;
const NO_BROWSER = listOf(['lit-ui-router’s runtime types under two names', ...COMPILED_PKGS.map((p) => `${p === REG.pkg ? 'the registry' : 'the lint plugin'}’s`)]);
// the cover index's fit verdict, told from the plate's own prices
export const SHEET11_VERDICT = `the split view — ${DOOR_N} doors priced alone across ${PKG_N} quarters; ${CHEAPEST.pkg} «${CHEAPEST.door}» is cheapest at ${CHEAPEST.gz} bytes${EMPTY(CHEAPEST)}, and ${NO_BROWSER} are the ${word(COMPILED.length)} doors no browser opens`;

const NOTE = {
  'lit-ui-router|.': 'flagship door',
  'lit-ui-router|./pure': `${REG_COST} gz cheaper—registration off`,
  'lit-ui-router|./register': 'umbrella—shared core shipped once',
  'lit-ui-router|./ui-router.register': 'one element',
  'lit-ui-router|./ui-view.register': 'one element',
  'lit-ui-router|./context': 'context seam, split out',
  'lit-ui-router|./view': 'both elements for either router, registration off',
  'lit-ui-router|./runtime': 'flagship door on ui-router-runtime, experimental',
  'lit-ui-router|./runtime/pure': 'the same, registration off',
  'lit-ui-router|./runtime/types': 'tag and context types for the runtime door, empty emit',
  'lit-ui-router|./runtime/tag-map': 'a second name for ./runtime/types, empty emit',
  'lit-ui-router-effect|.': 'full Effect layer',
  'lit-ui-router-mobx|.': 'Lit binding over the MobX store',
  'lit-ui-router-signals|.': 'Lit binding over the signals layer',
  'ui-router-signals|.': 'route signals, no renderer',
  'ui-router-mobx|.': 'observable store, no renderer',
  'ui-router-effect|.': 'route ref, Effect hooks, no renderer',
  'lit-ui-router-ssr|.': 'prerender bridge',
  'lit-ui-router-ssr|./client': 'browser half—hydrateRoot',
  'lit-ui-router-ssr|./register': 'served <ui-view>, registered',
  'lit-ui-router-ssr|./testing': 'counts served elements kept after boot, for tests',
  'lit-ui-router-ssr|./vite': 'Vite plugin—prerender worker configured for Lit',
  'ui-router-navigation-location-plugin|.': 'full plugin',
  'ui-router-navigation-location-plugin|./rollback': 'traverses back to the last good entry when a transition aborts',
  'ui-router-server|.': `${fmt(SRV_GAP)} gz under the flagship`,
  'ui-router-server|./redirects': 'redirect machinery',
  'ui-router-server|./url-matcher': 'standalone matcher',
  'ui-router-server|./hono': 'adapter',
  'ui-router-server|./fetch': 'adapter',
  'ui-router-server|./vite': 'adapter',
  'ui-router-server|./connect': 'adapter',
  'ui-router-server|./headless': `headless-router recipe the simulate pool builds—${SIM.gz} bytes`,
  'ui-router-server|./location': 'server location service',
  'ui-router-server|./url-config': 'mount URL config, shared with any router',
  'ui-router-server|./ssr': 'settle and dehydrate, for any renderer',
  'ui-router-server|./ssr/client': 'seed the boot transition, for any renderer',
  'ui-router-server|./prerender': 'prerender loop—static site from a mount table, no renderer',
  'ui-router-registry|.': 'empty emit, types only',
  'ui-router-registry|./effect': 'Effect adapter types, empty emit',
  'ui-router-registry|./mobx': 'MobX adapter types, empty emit',
  'ui-router-registry|./signals': 'signals adapter types, empty emit',
  'ui-router-registry|./runtime': 'typed state service for the runtime, empty emit',
  'ui-router-server|./strategies/simulate': 'simulate tier—pooled headless routers, loaded by the caller',
  'ui-router-server|./strategies/simulate-router': 'the simulate tier on routers the caller builds, experimental',
  'ui-router-server|./url-pattern': 'URLPattern URLs as plain data',
  'ui-router-server|./url-pattern/client': 'client half—URLPattern plugin',
  'ui-router-server|./url-pattern/server': 'server half—URLPattern compiler',
  'ui-router-devtools|.': 'recorder and event schema, no element',
  'ui-router-devtools|./console': 'recorded transitions logged to the console',
  'ui-router-devtools|./define': '<ui-router-devtools> panel, defined',
  'ui-router-devtools|./lazy': 'records from registration, panel loaded on mount',
  'ui-router-devtools|./map': 'nested Map laid out and drawn as an SVG string, no lit and no DOM',
  'ui-router-devtools|./tokens': 'panel color tokens as data',
  'ui-router-devtools|./lit-ui-router': 'Views panel adapter for lit-ui-router',
  'ui-router-devtools|./performance': 'transitions as performance-panel tracks',
  'ui-router-devtools|./plugin': 'plugin—appends the panel to the body',
  'ui-router-devtools|./testing': 'test helpers over recorded transitions',
  'ui-router-otel|.': 'transitions as OpenTelemetry spans',
  'ui-router-runtime|.': "headless router, core's object model, no dependencies",
  'ui-router-runtime|./compat': "every plugin under core's names, experimental",
  'ui-router-runtime|./url-rules': 'url rules plugin—matching, when(), otherwise()',
  'ui-router-runtime|./location/memory': 'memory location plugin',
  'ui-router-runtime|./location/hash': 'hash location plugin',
  'ui-router-runtime|./location/push-state': 'push-state location plugin',
  'ui-router-runtime|./location/navigation': 'Navigation API location plugin',
  'ui-router-runtime|./location/navigation-precommit': 'precommit option for either Navigation API location',
  'ui-router-runtime|./location/hash-navigation': 'hash urls on the Navigation API',
  'ui-router-runtime|./location/hash-history': 'hash urls on the History API',
  'ui-router-runtime|./custom-url-matchers': 'custom url matchers plugin—matchers of the caller’s own, such as URLPattern',
  'ui-router-runtime|./lazy-load': 'lazy load plugin—future states and lazyLoad()',
  'ui-router-runtime|./trace': "trace plugin—core's Trace, its categories and console lines",
  'ui-router-runtime|./transition-status': 'newest transition’s status, one callback per change',
  'ui-router-runtime|./installed': 'withPlugins()—a router typed by the plugins installed on it',
  'ui-router-runtime|./on-invalid': 'onInvalid() plugin',
  'ui-router-runtime|./go-after-abort': 'plugin: a go() to an aborted transition’s target starts at once',
  'ui-router-runtime|./resolves': 'resolves plugin—Resolvable, policies, and services',
  'ui-router-runtime|./views': 'views plugin—ViewService and core-neutral view types',
  'ui-router-runtime|./url-matcher': "the server's standalone matcher, public subset",
  'eslint-plugin-lit-ui-router|.': 'lint plugin—editor-side, never shipped',
};
for (const r of all) if (!NOTE[`${r.pkg}|${r.door}`]) throw new Error(`sheet 11: door ${r.n}, ${r.pkg} ${r.door}, has no NOTE`);
const SCHEDULE = schedule(
  'STRUCTURE SCHEDULE — minified bytes → gzipped bytes, deps external · note',
  ['#', 'package', 'door', 'minified', 'gzipped', 'note'],
  all.map((r) => [r.n, r.pkg, r.door, r.m, r.gz, NOTE[`${r.pkg}|${r.door}`]]),
);
// the runtime quarter's label, under its south corner, is the plate's lowest lettering
const RT_LBL = isoPt(OX, OY, RT_X + RT_W, RT_Y + RT_D);
const VB_H = Math.ceil(RT_LBL[1] + 34), VB_W = 1800;
// leaders land on the door each callout names: the server's index tower and the lint plugin's door, mid-face
const SRV_FACE = isoPt(OX, OY, SRV.x + SRV.s, SRV.y + SRV.s / 2, SRV.h * 0.7);
const LINT_FACE = isoPt(OX, OY, LINT.x + LINT.s / 2, LINT.y + LINT.s, LINT.h * 0.15);
const HONO = at('ui-router-server', './hono');
const FLAG_CAP = isoPt(OX, OY, FLAG.x + FLAG.s / 2, FLAG.y + FLAG.s / 2, FLAG.h);
// the devtools' three panel doors, each the whole <ui-router-devtools> element: the callout prices them as one band
const PANEL = ['./plugin', './lazy', './define'].map((d) => at('ui-router-devtools', d));
const DEV_REST = all.filter((r) => r.pkg === 'ui-router-devtools' && !PANEL.includes(r));
if (Math.min(...PANEL.map((d) => d.gz)) < 2 * Math.max(...all.filter((r) => !PANEL.includes(r)).map((r) => r.gz))) throw new Error('sheet 11: the callout sets the three panel doors apart as the tallest on the sheet by double, and the plate does not');
// the runtime quarter's notes: its compat door the tallest off the panel band, over its own index
const rt = (d) => fmt(at('ui-router-runtime', d).gz);
const RT_DOORS = all.filter((r) => r.pkg === 'ui-router-runtime');
const [RT, RT_COMPAT, RT_RULES, RT_MEM, RT_URL] = ['.', './compat', './url-rules', './location/memory', './url-matcher'].map((d) => at('ui-router-runtime', d));
const SRV_URL = at('ui-router-server', './url-matcher');
if (RT_DOORS.length !== 20) throw new Error(`sheet 11: the runtime paragraph tells twenty doors, and the plate carries ${RT_DOORS.length}`);
if (RT_COMPAT.gz !== Math.max(...all.filter((r) => !PANEL.includes(r)).map((r) => r.gz))) throw new Error('sheet 11: the notes call the runtime\'s ./compat the tallest door off the panel band, and the plate says otherwise');
const PANEL_FACE = isoPt(OX, OY, PANEL[2].x + 30, PANEL[2].y + PANEL[2].s, PANEL[2].h * 0.7);
const HONO_FACE = isoPt(OX, OY, HONO.x + HONO.s, HONO.y + HONO.s / 2, HONO.h / 2);

const svg = `<svg viewBox="0 0 ${VB_W} ${VB_H}" role="img" aria-label="Every exported entry of the ${PKG_N} publishable packages drawn as an isometric city split into ${PKG_N} package quarters: ${DOOR_N} door-buildings with footprints from minified bytes and heights from gzipped bytes, dependencies external. The lit-ui-router quarter shows twin flagship towers for the bare and pure entries, a second pair behind them for the runtime entries, three register doors, a view door in front of them, a low context door, and two flat doors for the runtime entry's types; the ui-router-server quarter is a ${word(SRV_DOORS.length)}-door storefront whose index tower prices ${fmt(SRV_GAP)} gzipped bytes under lit-ui-router's; the Effect, MobX, and signals companions, the navigation-location plugin, ui-router-effect, ui-router-signals, and ui-router-mobx stand alone as small one-door quarters; the SSR bridge between the client and server quarters holds ${word(SSR_DOORS.length)} doors—its index, client half, register entry, testing entry, and Vite plugin; eslint-plugin-lit-ui-router occupies a one-door quarter in the lower middle, and ui-router-registry occupies a ${word(REG_DOORS.length)}-door quarter north of the server storefront with empty emits drawn at the sheet's smallest lot—those ${word(COMPILED.length)} doors are the only ones on the sheet no browser loads; east of the storefront, ui-router-devtools stands ${word(DEV_REST.length + PANEL.length)} doors, three of them the tallest buildings on the sheet carrying the full devtools panel, with the one-door ui-router-otel quarter in front of it. A schedule below the drawing lists every entry with exact byte counts.">
${defs(P)}

${quarter(20, -42, 330, 200, `lit-ui-router — ${doorsOf('lit-ui-router')}`, 766, 222)}
${quarter(410, -90, 730, 210, `ui-router-server — ${doorsOf('ui-router-server')}`, 925, 340)}
${quarter(0, 345, 110, 415, 'lit-ui-router-effect', 176, 445, 'end')}
${quarter(120, 290, 260, 380, 'lit-ui-router-mobx', 240, 478, 'end')}
${quarter(290, 240, 400, 320, 'eslint-plugin-lit-ui-router', 450, 528, 'end')}
${quarter(420, 350, 570, 440, `navigation-location-plugin — ${doorsOf('ui-router-navigation-location-plugin')}`, 455, 700)}
${quarter(580, 250, 715, 335, `lit-ui-router-ssr — ${doorsOf('lit-ui-router-ssr')}`, 694, 733)}
${quarter(-170, 170, -90, 240, 'lit-ui-router-signals', 125, 288)}
${quarter(150, 470, 220, 530, 'ui-router-signals', 145, 540, 'end')}
${quarter(180, 570, 250, 630, 'ui-router-effect', 210, 614)}
${quarter(325, 500, 380, 550, 'ui-router-mobx', 384, 650)}
${quarter(REG_X - 12, REG_Y - 12, REG_X + 66, REG_Y + 106, `ui-router-registry — ${doorsOf('ui-router-registry')}`, 1136, 371, 'middle')}
${quarter(DEV_X - 10, DEV_Y - 10, DEV_X + 326, DEV_Y + 326, `ui-router-devtools — ${doorsOf('ui-router-devtools')}`, 1480, 705, 'end')}
${quarter(OTEL_X - 10, OTEL_Y - 10, OTEL_X + 53, OTEL_Y + 53, 'ui-router-otel', 1650, 772, 'middle')}
${quarter(RT_X - 10, RT_Y - 10, RT_X + RT_W, RT_Y + RT_D, `ui-router-runtime — ${doorsOf('ui-router-runtime')}`, RT_LBL[0], RT_LBL[1] + 18, 'middle')}

${bodies}

<!-- a callout's lines stand 14 apart: at 12 they touch -->
${txt(150, 120, `«.» and «./pure»: ${REG_COST} bytes gz apart —`, 'lbla')}
${txt(150, 134, 'the price of registration', 'lbla')}
${leader(370, 126, ...FLAG_CAP)}
${txt(1195, 185, 'three doors, one panel: «./plugin»,', 'lbls', 'end')}
${txt(1195, 199, '«./lazy», and «./define» each ship it', 'lbls', 'end')}
${txt(1195, 213, `whole, ${fmt(Math.min(...PANEL.map((d) => d.gz)))}–${fmt(Math.max(...PANEL.map((d) => d.gz)))} gz`, 'lbls', 'end')}
${leader(1205, 200, ...PANEL_FACE)}
${txt(1120, 108, `the two flagship doors: ${fmt(FLAG.gz)} · ${fmt(SRV.gz)} —`, 'lbl', 'end')}
${txt(1120, 122, `the client door leads the server by ${fmt(SRV_GAP)}`, 'lbl', 'end')}
${leader(1080, 128, ...SRV_FACE)}
${txt(766, 238, `doors ${EL1.n} and ${EL2.n}, one element each, sum to`, 'lbls')}
${txt(766, 252, `${fmt(ELEM_SUM)} gz — door ${UMB.n} ships the`, 'lbls')}
${txt(766, 266, `shared core once, at ${fmt(UMB.gz)}`, 'lbls')}
${txt(250, 560, `the lint plugin's door, ${fmt(LINT.gz)} gz, the`, 'lbls')}
${txt(250, 574, `registry's ${word(REG_DOORS.length)}, and ${word(TAGS.length)} of types: ${word(COMPILED.length)} no browser opens`, 'lbls')}
${leader(456, 556, ...LINT_FACE)}
${txt(1120, 695, `three adapters within ${fmt(ADAPTER_SPREAD)} bytes of one`, 'lbla', 'end')}
${txt(1120, 709, 'another — thin skins on one server core', 'lbla', 'end')}
${leader(1000, 684, ...HONO_FACE)}

${txt(1120, 26, `SCALE — 1 px of height = ${GZ_PER_PX} gz bytes, the step that stands the tallest door within ${DOOR_MAX} px`, 'lbls', 'end')}
<!-- the recipe outgrew one line and ran across the tallest door's cap: it reads
     as its own stages instead, each hung on the plate's right margin -->
${PLATE.used.split(' + ').map((stage, i) => txt(1120, 40 + i * 14, i ? `+ ${stage}` : `PROBE — ${stage}`, 'lblf', 'end')).join('\n')}
</svg>`;

export const sheet11 = {
  num: 11, id: 'entries', rev: 'W',
  title: 'THE ENTRY QUARTERS',
  sub: `ALTITUDE 2⅞ — the same wire, cut by published package · every exported entry priced alone · ${DOOR_N} doors in ${PKG_N} package quarters, footprint from minified bytes and height from gzipped, dependencies external — ${BASIS}`,
  scale: `${word(PKG_N).toUpperCase()} PACKAGES`,
  form: 'ENTRY QUARTERS',
  svg,
  schedule: SCHEDULE,
  caption: `This is the split view to sheet 10's unified bundle: all ${DOOR_N} exported entries across the ${PKG_N} publishable packages bundled alone, with dependencies and peers external—the Codecov bundle-analysis series drawn as package skylines.`,
  notes: `
<p><strong>Method.</strong> This sheet runs sheet 10's doors probe across every exported entry of all ${PKG_N} publishable packages: each entry is bundled alone with <a href="${HOME.rolldown}">rolldown</a>, minified, with declared dependencies and peers external—the exact cost a consumer's bundler pays at that door and byte-for-byte the <code>&lt;pkg&gt;-&lt;label&gt;-esm</code> series CI uploads to <a href="${HOME.codecov}">Codecov</a>. Footprint encodes minified bytes; height encodes gzipped bytes on a stepped scale, taking the smallest round step from ${GZ_STEPS[0]} up at which the tallest door stays within ${DOOR_MAX} px (${fmt(GZ_PER_PX)} bytes/px at this ref, standing ${npmLink('ui-router-devtools')}'s panel doors at ${Math.round(HT(TALLEST_GZ))} px while doors under ${fmt(6 * GZ_PER_PX)} gz sit on the 6-px floor). Every count reads at build time from <code>www/atlas.lit-ui-router.dev/data/census-doors.json</code> (${BASIS}, probed as <code>${PLATE.used}</code>), and any unplaced door fails the build. Quarters do not sum because doors overlap—<code>./pure</code> is <code>.</code> minus element registration—which is what the split view isolates against sheet 10's unified app bundle.</p>
<p><strong>Flagship registration is cheap, while the element doors overlap.</strong> The twin towers <code>.</code> and <code>./pure</code> differ by ${REG_COST} gzipped bytes, the full cost of custom-element registration. Register doors invert that trade-off: the two single-element doors sum to ${fmt(ELEM_SUM)} gz while the umbrella <code>./register</code> costs ${fmt(UMB.gz)}, because each element door bundles the shared element core. Import the umbrella or one element door; importing both single-element doors ships the shared core twice. <code>./runtime</code> and <code>./runtime/pure</code> repeat the twin towers on ${npmLink('ui-router-runtime')} at ${fmt(at('lit-ui-router', './runtime').gz)} and ${fmt(at('lit-ui-router', './runtime/pure').gz)} gz, and <code>./runtime/types</code> types their tags and the router context with an empty emit, as does its second name, <code>./runtime/tag-map</code>. <code>./view</code> carries both elements for either router, registration off, at ${fmt(at('lit-ui-router', './view').gz)} gz. The router beneath stays external in both: <code>@uirouter/core</code> under <code>.</code>, the optional <code>ui-router-runtime</code> peer under <code>./runtime</code>.</p>
<p><strong>The server quarter spreads thin adapters across one core.</strong> ${word(SRV_DOORS.length).replace(/^./, (c) => c.toUpperCase())} doors sit in the server quarter: an index at ${fmt(SRV.gz)} gz (${fmt(SRV_GAP)} under the client flagship); redirect and matcher wings at ${fmt(at('ui-router-server', './redirects').gz)} and ${fmt(at('ui-router-server', './url-matcher').gz)}; three framework adapters—<a href="${HOME.hono}">Hono</a>, <a href="${HOME.fetch}">Fetch</a>, and <a href="${HOME.connect}">Connect</a>—within ${ADAPTER_SPREAD} bytes of each other as thin skins over one core, and the <a href="${HOME.vite}">Vite</a> plugin at ${fmt(VITE.gz)}; along the north edge, <code>./strategies/simulate</code> (the pooled simulate tier a caller's loader imports) at ${fmt(STRAT.gz)}, <code>./strategies/simulate-router</code> (the same tier on routers the caller builds) at ${fmt(STRAT_RT.gz)}, and the URLPattern trio (plain-data URLs, client plugin, and server compiler) at ${listOf(URLP.map((d) => fmt(d.gz)))}; and the ${word(SMALL.length)} cheapest doors, ${SMALL.map((d, i) => `${i === SMALL.length - 1 ? 'and ' : ''}<code>${d.door}</code> at ${d.gz}${i ? '' : ' bytes'}`).join(SMALL.length > 2 ? ', ' : ' ')}, ${SMALL_TAIL}.</p>
<p><strong>The SSR quarter bridges client and server, with Effect beside it.</strong> ${Cap(word(TOLD.pair.length))} more quarters sit south and between: ${npmLink('lit-ui-router-effect')} enters at ${fmt(EFF.gz)} gz through its single door, and ${npmLink('lit-ui-router-ssr')} opens ${word(SSR_DOORS.length)} doors—the prerender index at ${fmt(SSR.gz)} gz, <code>./client</code> (the browser half that adopts a served render) at ${fmt(SSR_CLIENT.gz)}, <code>./register</code> (defining <code>&lt;ui-router&gt;</code> and a served <code>&lt;ui-view&gt;</code> in place of <code>lit-ui-router/register</code>) at ${fmt(SSR_REG.gz)}, <code>./testing</code> (stamping served elements before boot and counting those kept) at ${fmt(SSR_TEST.gz)}, and <code>./vite</code> (the server's Vite plugin with the prerender worker configured for Lit) at ${fmt(SSR_VITE.gz)}. The SSR quarter stands between the client and server quarters because it is the single package here that peers both ${npmLink('lit-ui-router')} and ${npmLink('ui-router-server')} (sheet 4 draws that bridge). npm serves it under <code>latest</code> at <code>${SSR_NPM.version}</code>, matching its <a href="${HOME.repo}/blob/main/packages/lit-ui-router-ssr/package.json"><code>package.json</code></a> at this ref.</p>
<p><strong>${Cap(word(TOLD.alone.length))} single-door quarters each cost under ${ALONE_UNDER} of the flagship's door.</strong> ${npmLink('lit-ui-router-signals')} binds the router to a Lit host at ${fmt(SIG.gz)} gz. The renderer-free halves—${npmLink('ui-router-signals')}, ${npmLink('ui-router-effect')}, and ${npmLink('ui-router-mobx')}—enter at ${fmt(USG.gz)}, ${fmt(UEF.gz)}, and ${fmt(UMX.gz)}, each under ${ALONE_UNDER} of the flagship's ${fmt(FLAG.gz)}. npm serves all ${word(TOLD.alone.length)} under <code>latest</code> at <code>${latest('lit-ui-router-signals')}</code>, <code>${latest('ui-router-signals')}</code>, <code>${latest('ui-router-effect')}</code>, and <code>${latest('ui-router-mobx')}</code>, matching their <code>package.json</code> files at this ref.</p>
<p><strong>Plugins cost a fraction of the core.</strong> The ${npmLink('lit-ui-router-mobx', 'MobX Lit binding')} enters at ${fmt(MOBX.gz)} gz, its store at ${fmt(UMX.gz)}, and the ${npmLink('ui-router-navigation-location-plugin', 'navigation-location plugin')} at ${fmt(NAV.gz)}, with <code>./rollback</code>—which returns an aborted back or forward to its own history entry—beside it at ${fmt(at('ui-router-navigation-location-plugin', './rollback').gz)}—each under a quarter of the flagship's ${fmt(FLAG.gz)}. Both the Effect and SSR index doors (${fmt(EFF.gz)} and ${fmt(SSR.gz)}) cost under half the flagship's <code>.</code> door at ${fmt(FLAG.gz)}. The state machine they defer to—sheet 10's ${npmLink('@uirouter/core')}, external here by design—carries the weight; adapters cost a fraction of it.</p>
<p><strong>Door ${LINT.n} runs in a lint host, never in a browser.</strong> ${npmLink('eslint-plugin-lit-ui-router')} (<a href="${HOME.repo}/issues/676">#676</a>) is one of the family's ${word(COMPILED_PKGS.length)} non-runtime published packages: its ${fmt(LINT.m)} minified / ${fmt(LINT.gz)} gz footprint is what a <em>lint host</em> loads at author time. The probe prices every published entry without exception, showing that the plugin equals ${LINT_SHARE}% of the flagship's weight inside a tool that already holds Node's module graph resident. None of it enters an app bundle: it peers <a href="${HOME.eslint}">ESLint</a> alone (oxlint loads it unpeered as a <a href="${HOME.jsPlugins}">JS plugin</a>) and never ${npmLink('@uirouter/core')}, which is why sheet 2 omits it.</p>
<p><strong>Doors ${REG.n}–${REG_DOORS.at(-1).n} are empty emits.</strong> ${npmLink('ui-router-registry')} ships types alone: an app augments its <code>Register</code> interface so <code>StateName</code>, <code>ParamsOf</code>, and typed <code>StateService</code> narrow to that app's states in the type checker. Its index door, ${word(REG_ADAPT.length)} adapter doors (${listOf(REG_ADAPT.map((r) => `<code>${r.door}</code>`))}, typing the route state returned by ${listOf(REG_ADAPT.map((r) => npmLink(`ui-router-${r.door.slice(2)}`)))}), and <code>./runtime</code> (typing the state service of a ${npmLink('ui-router-runtime')} router) each bundle to ${fmt(REG.m)} minified bytes and ${fmt(REG.gz)} gz—gzip framing around nothing. The floors draw them at the sheet's smallest lot (${fmt(+REG.s.toFixed(1))} × ${fmt(+REG.s.toFixed(1))} × ${fmt(+REG.h.toFixed(1))}), making the index the cheapest door on the plate. npm serves it under <code>latest</code> at <code>${latest('ui-router-registry')}</code>; it peers ${npmLink('@uirouter/core')} for the declarations it narrows and adds zero bytes to any bundle.</p>
<p><strong>The devtools panel doors set the sheet's height scale.</strong> ${npmLink('ui-router-devtools')} opens ${word(PANEL.length + DEV_REST.length)} doors. Three of them—<code>./plugin</code>, <code>./lazy</code>, and <code>./define</code>—ship the full <code>&lt;ui-router-devtools&gt;</code> panel at ${fmt(Math.min(...PANEL.map((d) => d.gz)))}–${fmt(Math.max(...PANEL.map((d) => d.gz)))} gz, standing more than twice as tall as any other door on the sheet and driving the stepped height scale. Its other ${word(DEV_REST.length)} doors enter at ${listOf([...DEV_REST].sort((a, b) => b.gz - a.gz).map((d) => `${fmt(d.gz)} (<code>${d.door}</code>)`))}. ${npmLink('ui-router-otel')} reports router transitions as OpenTelemetry spans through one door at ${fmt(at('ui-router-otel', '.').gz)} gz. Both register via <code>router.plugin()</code>.</p>
<p><strong>The runtime quarter splits core's object model across plugin doors.</strong> ${npmLink('ui-router-runtime')} opens ${word(RT_DOORS.length)} doors: the headless router at <code>.</code> (${fmt(RT.gz)} bytes gz), with each capability core builds in on an entry of its own, so a bundle holds only what it imports. Six locations share one plugin shape: <code>./location/memory</code> at ${fmt(RT_MEM.gz)}; <code>hash</code>, <code>hash-history</code>, and <code>hash-navigation</code>, which keep the url in the fragment, at ${rt('./location/hash')}, ${rt('./location/hash-history')}, and ${rt('./location/hash-navigation')}; <code>push-state</code> at ${rt('./location/push-state')}; and <code>navigation</code> at ${rt('./location/navigation')}. <code>./location/navigation-precommit</code>, at ${rt('./location/navigation-precommit')}, is an option for the two on the Navigation API. The <code>navigation</code> door opens the location ${npmLink(BRIDGE.name)} holds on core ${BRIDGE.core}, and each package ships its own copy (sheet 2G). <code>./url-rules</code> adds matching at ${fmt(RT_RULES.gz)}, <code>./resolves</code> data loading at ${rt('./resolves')}, <code>./views</code> the view service at ${rt('./views')}, <code>./lazy-load</code> future states at ${rt('./lazy-load')}, <code>./custom-url-matchers</code> a matcher of the caller's own at ${rt('./custom-url-matchers')}, <code>./trace</code> core's trace at ${rt('./trace')}, <code>./on-invalid</code> the invalid-target hook at ${rt('./on-invalid')}, and <code>./go-after-abort</code> a navigation that starts while an aborted one to the same target still runs a hook, at ${rt('./go-after-abort')}. <code>./compat</code> gathers the router, those plugins, and four of the locations under core's names at ${fmt(RT_COMPAT.gz)}, the tallest door off the devtools panel band. Two small doors serve any setup: <code>./transition-status</code> (${rt('./transition-status')}) reports the newest transition, and <code>./installed</code> (${rt('./installed')}) types a router by its plugins. <code>./url-matcher</code> ships the server's standalone matcher at ${fmt(RT_URL.gz)} against the server door's ${fmt(SRV_URL.gz)}.</p>
<p><strong>How this ledger pairs with sheet 10's receipt.</strong> This split view is the seller's ledger—each door's price at the threshold. Sheet 10 is the buyer's receipt—what one app's bundler kept after tree-shaking (${fmt(RECEIPT)} of the flagship's ${fmt(FLAG.gz)} gz). <a href="${HOME.codecov}">Codecov</a> tracks the ledger per commit; sheet 10 audits the receipt.</p>`,
  key: [
    keyRow('<rect x="8" y="3" width="18" height="12" class="sk fp"/>', 'exported entry — height = gz, deps external'),
    keyRow('<rect x="8" y="3" width="18" height="12" class="sk fa"/>', 'a lit-ui-router door'),
    keyRow('<rect x="4" y="2" width="26" height="13" class="skf fnone" stroke-dasharray="4 3"/>', `quarter = one published package · ${DOOR_N} doors, ${PKG_N} packages`),
  ].join('\n'),
};
