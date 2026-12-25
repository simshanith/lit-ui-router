// SHEET 2B — THE COUPLING BENCH: the standalone page for the interactive plate.
// The drawing itself is generator/coupling-bench.mjs; this file is the sheet
// around it — the title block, the method prose and the key.  Every figure in
// the prose is looked up in census-couplings.json through a THROWING lookup, so
// a contract that changes ranges changes the sentence or breaks the build.
import { readFileSync } from 'node:fs';
import { PROJECT_MARK, titleBlock } from './chrome.mjs';
import { keyRow, npmUrl } from './helpers.mjs';
import { AT_CEILING, BENCH_COLUMNS, CORE_ONLY, TWO_TIES, couplingBenchSection } from './coupling-bench.mjs';
import { CORE_OPTIONAL, FREE_PARTS, FREE_TAKERS, INSTRUMENTS } from './sheet2.mjs';

const C = JSON.parse(readFileSync(new URL('../data/census-couplings.json', import.meta.url), 'utf8'));

const T = C.totals;
// the notes say each instrument ties the wall and no published sibling
for (const { name } of INSTRUMENTS) {
  const sibs = C.rows.filter((r) => r.from === name && r.drawn && C.nodes.some((n) => n.key === r.to && n.kind === 'published'));
  if (sibs.length) throw new Error(`sheet2b: the notes say ${name} ties no published sibling, and it ties ${sibs.map((r) => r.to)}`);
}
const contract = (from, to) => {
  const r = C.rows.find((x) => x.from === from && x.to === to);
  if (!r) throw new Error(`sheet2b: census-couplings.json has no contract ${from} -> ${to}`);
  return r;
};
const node = (key) => {
  const n = C.nodes.find((x) => x.key === key);
  if (!n) throw new Error(`sheet2b: census-couplings.json has no node ${key}`);
  return n;
};
const version = (key) => node(key).version;
// a package's registry page: a bench node, or a contract the plate files off the bench
const npmLink = (name, text = `<code>${name}</code>`) => {
  if (!C.nodes.some((x) => x.key === name) && !C.rows.some((r) => r.to === name)) throw new Error(`sheet2b: census-couplings.json names no package ${name}`);
  return `<a href="${npmUrl(name)}">${text}</a>`;
};
// the homes the notes name off the plate: npm's install and manifest docs, pnpm catalogs, the workspace file
const HOME = {
  install: 'https://docs.npmjs.com/cli/v11/commands/npm-install',
  manifest: 'https://docs.npmjs.com/cli/v11/configuring-npm/package-json',
  peerMeta: 'https://docs.npmjs.com/cli/v11/configuring-npm/package-json#peerdependenciesmeta',
  catalogs: 'https://pnpm.io/catalogs',
  workspace: 'https://github.com/simshanith/lit-ui-router/blob/main/pnpm-workspace.yaml',
};
const declaredBy = (to) => C.rows.filter((r) => r.to === to);
const declares = (from) => C.rows.filter((r) => r.from === from);
// the notes say the free part declares nothing; sheet 2 holds that the flagship and the registry alone declare it, optionally, at one range
const [FREE_TAKER] = FREE_TAKERS;
if (declares(FREE_PARTS[0].name).length) throw new Error('sheet 2B: the notes say the free part declares no contract, and the plate gives it one');

const CORE_PEER = contract('lit-ui-router', '@uirouter/core');
const LIT_PEER = contract('lit-ui-router', 'lit');
const OXC = contract('lit-ui-router', '@oxc-project/runtime');
const SRV_CORE = contract('ui-router-server', '@uirouter/core');
const MBX_LIT = contract('lit-ui-router-mobx', 'lit-ui-router');
const NAV_CORE = contract('ui-router-navigation-location-plugin', '@uirouter/core');
const ESL_PEER = contract('eslint-plugin-lit-ui-router', 'eslint');
const CORE_PEERS = declaredBy('@uirouter/core');
const LIT_PEERS = declaredBy('lit');
const SSR_LIT = contract('lit-ui-router-ssr', 'lit-ui-router');
const SSR_SRV = contract('lit-ui-router-ssr', 'ui-router-server');
const MBX = declares('lit-ui-router-mobx');
const SHIPPED = C.rows.filter((r) => r.kind === 'dep');
// "no router among the shipped dependencies" and the helper's other carriers are read, never typed
if (SHIPPED.some((r) => /ui-?router/.test(r.to))) throw new Error('sheet2b: a shipped dependency is a router, and the notes say none is');
if (declares('lit-ui-router').filter((r) => r.kind === 'dep').length !== 1) throw new Error('sheet2b: lit-ui-router no longer ships exactly one dependency');
if (MBX.some((r) => r.kind === 'dep')) throw new Error('sheet2b: lit-ui-router-mobx declares a dependency, and the notes say it declares none');
const OXC_ALSO = SHIPPED.filter((r) => r.to === OXC.to && r.from !== OXC.from);
if (OXC_ALSO.some((r) => r.range !== OXC.range)) throw new Error('sheet2b: another package ships the oxc runtime helper at a different range');
const NO_ROUTER = T.deps === 2 ? 'neither of the two shipped dependencies is a router' : `none of the ${T.deps} shipped dependencies is a router`;
const WORD = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const Cap = (w) => w[0].toUpperCase() + w.slice(1);
const listOf = (xs) => (xs.length < 3 ? xs.join(' and ') : `${xs.slice(0, -1).join(', ')}, and ${xs.at(-1)}`);
// the two-tie paragraph names ssr, lit-ui-router-effect, lit-ui-router-signals, lit-ui-router-mobx and the registry, in that order of telling
if (TWO_TIES.map(([k]) => k).sort().join() !== 'lit-ui-router-effect,lit-ui-router-mobx,lit-ui-router-signals,lit-ui-router-ssr,ui-router-registry')
  throw new Error(`sheet2b: the notes name ssr, lit-ui-router-effect, lit-ui-router-signals, lit-ui-router-mobx and ui-router-registry as the nodes that tie two siblings or more, but the bench has [${TWO_TIES.map(([k]) => k)}]`);
// the registry's sibling ties, every one optional: the three renderer-free packages it types and the free part
const REG_SIBS = TWO_TIES.find(([k]) => k === 'ui-router-registry')[1].map((to) => contract('ui-router-registry', to));
if (!REG_SIBS.every((r) => r.optional && r.kind === 'peer') || REG_SIBS.map((r) => r.to).sort().join() !== 'ui-router-effect,ui-router-mobx,ui-router-runtime,ui-router-signals')
  throw new Error(`sheet2b: the notes call the registry's sibling ties optional peers on the three renderer-free packages and the free part, and the plate files [${REG_SIBS.map((r) => `${r.to} ${r.optional ? 'optional ' : ''}${r.kind}`)}]`);
// the drawn ties in red: every optional contract that lands on the bench
const CORE_STRUCTURAL = CORE_OPTIONAL.filter((k) => k !== 'ui-router-server');
const RED_TIES = C.rows.filter((r) => r.drawn && r.optional);
if (RED_TIES.some((r) => !(CORE_OPTIONAL.includes(r.from) && r.to === '@uirouter/core') && r.from !== 'ui-router-registry' && !(r.from === FREE_TAKER.from && r.to === FREE_TAKER.to))) throw new Error(`sheet2b: the red paragraph tells the optional core ties sheet 2 holds, the registry's, and the flagship's, and the plate draws [${RED_TIES.map((r) => `${r.from} -> ${r.to}`)}]`);
// the middle-column paragraph puts the navigation plugin on the wall's baseline among the core-only nodes
if (!CORE_ONLY.includes('ui-router-navigation-location-plugin')) throw new Error(`sheet2b: the notes stand the navigation plugin in the core-only column, but it holds [${CORE_ONLY}]`);
const MBX_UMX = contract('lit-ui-router-mobx', 'ui-router-mobx');
// a range's floor against the version the tree ships: the notes say where it stands
const floorAt = (c, name) => (c.range === `^${version(name)}` ? 'at' : 'below');
const MBX_SIBS = TWO_TIES.find(([k]) => k === 'lit-ui-router-mobx')[1];
const SIG_LIT = contract('lit-ui-router-signals', 'lit-ui-router');
const SIG_USG = contract('lit-ui-router-signals', 'ui-router-signals');
const EFF_LIT = contract('lit-ui-router-effect', 'lit-ui-router');
const EFF_UEF = contract('lit-ui-router-effect', 'ui-router-effect');
// the lit lane is the flagship's range; a package that declares another is named off it
const ON_LANE = LIT_PEERS.filter((r) => r.range === LIT_PEER.range);
const OFF_LANE = LIT_PEERS.filter((r) => r.range !== LIT_PEER.range);
if (ON_LANE.length < 2) throw new Error('sheet2b: the notes call the flagship’s lit range a lane, but no other package declares it');
const LANE_COUNT = OFF_LANE.length ? `${ON_LANE.length} of the ${LIT_PEERS.length}` : `all ${LIT_PEERS.length}`;
const OFF_CLAUSE = OFF_LANE.map((r) => `; <code>${r.from}</code> narrows it to <code>${r.range}</code>`).join('');
const OXC_CLAUSE = OXC_ALSO.length ? `; ${OXC_ALSO.map((r) => `<code>${r.from}</code>`).join(' and ')} ${OXC_ALSO.length === 1 ? 'ships' : 'ship'} the same helper at the same range` : '';

export const sheet2b = {
  num: '2B', id: 'coupling-bench', rev: 'M',
  title: 'THE COUPLING BENCH',
  sub: `ALTITUDE 2 — INTERACTIVE PLATE: sheet 2A’s joints as live package contracts · ${T.nodes} nodes in ${BENCH_COLUMNS} columns, ${T.drawnContracts} straight-run edges · declared ranges on hover`,
  scale: `${T.nodes} NODES · ${T.drawnContracts} DRAWN CONTRACTS`,
  form: 'INTERACTIVE COUPLING GRAPH',
  caption: `Sheets 2 and 2A as live package contracts: ${T.nodes} nodes and ${T.drawnContracts} edges in ${BENCH_COLUMNS} straight-run columns, with ${T.peers} peers and only ${T.deps} shipped dependencies. Hover an edge for its packed range and manifest section, or a building for its version and inbound or outbound declarations.`,
};

// the cover index's fit verdict, told from the plate's own tallies
export const SHEET2B_VERDICT = `2A’s joints made live — ${T.drawnContracts} published contracts with packed ranges on hover: ${T.peers} peers to ${T.deps} dependencies across ${T.published} packages, and ${T.deps === 2 ? 'neither dependency is a router' : 'no dependency is a router'}`;

const notes = `
<p><strong>This plate plots the package contracts npm reads.</strong> Where sheet 2 explodes the assembly and sheet 2A labels API calls, here every edge comes from what <a href="${HOME.install}"><code>npm install</code></a> resolves. It keeps sheet 2A's spatial layout: ${npmLink('@uirouter/core')} stands as the socket wall at left under ${npmLink('lit')}, the Lit companions stack at right, the server sits below with its optional core tie, and <code>lit-ui-router-effect</code> and <code>lit-ui-router-ssr</code> stand one column farther out under ${npmLink('ui-router-signals')}.</p>
<p><strong>Core-only packages stand in the middle column.</strong> ${LIT_PEERS.length} of the ${T.published} published packages declare <code>lit</code> directly; ${listOf(CORE_ONLY.map((k) => npmLink(k)))} require neither <code>lit</code> nor any package that does, so they occupy a dedicated middle column between the wall and the Lit column, with the navigation plugin on the wall's baseline. Every other building reaches across at least two column gaps, while these ${CORE_ONLY.length} reach across one—the navigation plugin along a single horizontal run. Clearing that column also leaves a direct vertical between ${npmLink('lit-ui-router-mobx')} and ${npmLink('lit-ui-router')}. Every tie is straight by construction: the generator throws if any same-column tie passes through a third building rather than curving around a neighbor.</p>
<p><strong>${Cap(WORD[INSTRUMENTS.length])} instruments sit at the foot of the wall.</strong> ${INSTRUMENTS.map((r) => npmLink(r.name)).join(' and ')}—sheet 2's instruments—each tie the wall and no published sibling, so they stand together at the wall's foot apart from the core-only column.</p>
<p><strong>Each edge is one published manifest entry.</strong> An edge carries its section (<code>peerDependencies</code> or <code>dependencies</code>), packed range, and <a href="${HOME.peerMeta}"><code>peerDependenciesMeta</code></a> optional flag from <a href="${HOME.manifest}"><code>package.json</code></a>. <code>devDependencies</code> are excluded because they never reach a consumer install. Of ${T.contracts} total contracts across the ${T.published} published packages, ${T.drawnContracts} land on bench nodes; the other ${T.contracts - T.drawnContracts} appear in the side panel under OFF THE BENCH (${npmLink('effect')}, ${npmLink('@lit-labs/ssr')}, ${npmLink('eslint')}, and other external packages).</p>
<p><strong>Packages with two or more sibling ties need extra lanes.</strong> ${Cap(WORD[TWO_TIES.length])} packages tie two or more siblings: (1) ${npmLink('lit-ui-router-ssr')} declares ${npmLink('lit-ui-router', `<code>lit-ui-router ${SSR_LIT.range}</code>`)} and ${npmLink('ui-router-server', `<code>ui-router-server ${SSR_SRV.range}</code>`)}, requiring an outer column because a tie down the companions column would cut through <code>lit-ui-router-mobx</code>; (2) ${npmLink('lit-ui-router-effect')} shares that outer column for the same reason, declaring <code>lit-ui-router ${EFF_LIT.range}</code> and ${npmLink('ui-router-effect', `<code>ui-router-effect ${EFF_UEF.range}</code>`)} back to the core-only column; (3) ${npmLink('lit-ui-router-signals')} declares <code>lit-ui-router ${SIG_LIT.range}</code> and <code>ui-router-signals ${SIG_USG.range}</code> from above the flagship in the companions column, with <code>ui-router-signals</code> seated over effect; (4) ${npmLink('lit-ui-router-mobx')} declares <code>lit-ui-router ${MBX_LIT.range}</code> vertically down the companions column and ${npmLink('ui-router-mobx', `<code>ui-router-mobx ${MBX_UMX.range}</code>`)} across to the foot of the core-only column; and (5) ${npmLink('ui-router-registry')} declares ${REG_SIBS.length} optional peers at ${listOf([...new Set(REG_SIBS.map((r) => `<code>${r.range}</code>`))])} on ${listOf(REG_SIBS.map((r) => `<code>${r.to}</code>`))}—standing between <code>ui-router-effect</code> and <code>ui-router-mobx</code> for adjacent vertical ties while its third runs out to <code>ui-router-signals</code> and its fourth passes under the server to <code>ui-router-runtime</code>.</p>
<p><strong>Catalog references are resolved to packed ranges.</strong> In source manifests, every range is a pnpm <a href="${HOME.catalogs}">catalog</a> reference (<code>${CORE_PEER.spec}</code> rather than <code>${CORE_PEER.range}</code>) rewritten at pack time. <code>census-couplings.mjs</code> resolves each reference against the archive's <a href="${HOME.workspace}"><code>pnpm-workspace.yaml</code></a> and stores both forms so the panel displays what is written alongside what consumers install. External anchors <code>@uirouter/core</code> (${version('@uirouter/core')}) and <code>lit</code> (${version('lit')}) take their resolved versions from the lockfile.</p>
<p><strong>Nearly every contract is a peer dependency.</strong> Of ${T.contracts} declared contracts, ${T.peers} are peers and ${T.deps} are shipped dependencies—${NO_ROUTER}. <code>lit-ui-router</code> declares <code>@uirouter/core ${CORE_PEER.range}</code> and <code>lit ${LIT_PEER.range}</code> as peers, shipping only ${npmLink(OXC.to)} (<code>${OXC.range}</code>) as a wide-range runtime helper${OXC_CLAUSE}. <code>lit-ui-router-mobx</code> ships zero dependencies: all ${MBX.length} contracts are peers, including its ${MBX_SIBS.length} sibling joints—<code>lit-ui-router ${MBX_LIT.range}</code> (${floorAt(MBX_LIT, 'lit-ui-router')} the flagship's ${version('lit-ui-router')}) and <code>ui-router-mobx ${MBX_UMX.range}</code> (${floorAt(MBX_UMX, 'ui-router-mobx')} its store's ${version('ui-router-mobx')}).</p>
<p><strong>Packages share a tested Lit compatibility lane.</strong> <code>${LIT_PEER.range}</code> is declared by ${LANE_COUNT} packages that touch <code>lit</code>${OFF_CLAUSE}. The lockfile resolves <em>two</em> Lit majors (${version('lit')}), confirming both majors run in the test suite.</p>
<p><strong>Optional peers are dashed red, and the lint plugin stands alone.</strong> Drawn in red dashes, <code>ui-router-server</code> declares <code>@uirouter/core ${SRV_CORE.range}</code> optionally because its default matcher tier never loads core (crossed out on sheet 2A); ${listOf(CORE_STRUCTURAL.map((k) => `<code>${k}</code>`))} mark the same peer optional because each types its router structurally; and <code>ui-router-registry</code> marks all ${REG_SIBS.length} sibling peers optional so apps install only what they use. <code>${FREE_TAKER.from}</code> declares <code>${FREE_TAKER.to} ${FREE_TAKER.range}</code> optionally too, for its <code>./runtime</code> entries. Separately, ${npmLink('eslint-plugin-lit-ui-router')} sits in an isolated bay declaring ${declares('eslint-plugin-lit-ui-router').length} off-bench contracts (<code>eslint ${ESL_PEER.range}</code> and shipped <code>${SHIPPED.find((r) => r.from === 'eslint-plugin-lit-ui-router').to}</code>) with zero ties to any sibling. Below it in the same column, ${npmLink(FREE_PARTS[0].name)}, sheet 2's free part, declares no contract and takes ${WORD[FREE_TAKERS.length]} optional ties, from ${listOf(FREE_TAKERS.map((r) => `<code>${r.from}</code>`))}.</p>
<p><strong>Core peer counts and how buildings are sized.</strong> ${CORE_PEERS.length} of the ${T.published} published packages declare <code>@uirouter/core</code> (${CORE_PEERS.filter((r) => r.optional).length} optionally), and <code>${NAV_CORE.from}</code> declares only <code>@uirouter/core ${NAV_CORE.range}</code>. Building front-face area tracks sloc between a legible minimum and a ceiling${AT_CEILING.length ? ` that ${AT_CEILING.length < 2 ? '' : `${AT_CEILING.slice(0, -1).map((k) => `<code>${k}</code>`).join(', ')}${AT_CEILING.length > 2 ? ',' : ''} and `}<code>${AT_CEILING.at(-1)}</code> ${AT_CEILING.length < 2 ? 'reaches' : 'reach'}` : ''}, and building stories match the quantized <code>courses</code> band from <code>census-bricks.json</code>.</p>`;

const key = [
  keyRow('<line x1="2" y1="9" x2="44" y2="9" stroke="var(--accent)" stroke-width="2.2"/>', '<code>peerDependencies</code> entry—supplied by the consumer'),
  keyRow('<line x1="2" y1="9" x2="44" y2="9" stroke="var(--ink-soft)" stroke-width="1.6" stroke-dasharray="5 4"/>', '<code>dependencies</code> entry—shipped inside the tarball'),
  keyRow('<line x1="2" y1="9" x2="44" y2="9" stroke="var(--red)" stroke-width="1.6" stroke-dasharray="4 5"/>', 'optional peer—<code>peerDependenciesMeta</code> allows omitting it'),
  keyRow('<rect x="6" y="2" width="36" height="14" fill="none" stroke="var(--accent)" stroke-width="2"/>', 'external anchor—core and lit, versions from lockfile'),
  keyRow('<rect x="6" y="2" width="36" height="14" fill="none" stroke="var(--edge)" stroke-width="1.1"/>', 'published package—area ≈ sloc, stories = brick courses'),
].join('\n');

export function sheet2bPage() {
  return `${couplingBenchSection({ caption: sheet2b.caption })}
<section class="sheet" id="sheet-2B" aria-label="Sheet 2B notes: ${sheet2b.title}">
  <div class="sheet-head"><span class="proj">${PROJECT_MARK} — DRAWING SET</span><span class="shno">SHEET 2B · METHOD &amp; BASIS</span></div>
  <div class="notes-grid">
    <div class="notes">
      <h3>GENERAL NOTES</h3>
      ${notes}
    </div>
    <div class="keyblock">
      <h3>KEY</h3>
      <table>${key}</table>
      ${titleBlock(sheet2b)}
    </div>
  </div>
</section>`;
}
