// The slices' census: a QUERY over the cabinet, no measuring here. A slice is one family of
// published packages (its subjects) with the kin they build on and the working tools their tasks run.
//   subjects  FAMILIES, a hand table: every published package in exactly one slice.
//   kin       packages/ members a subject reaches through workspace dependencies (census-files),
//             each hop carried by an edge of the «ci» graph (census-plate).
//   tools     tools/ members a subject's task cites a file of (census-mass3b).
//   rooms     a subject's files on the city ruler: sloc (census-files), touches (census-weather),
//             lit or shadow (census-shadow), reconciled to census-city.
import { readFileSync } from 'node:fs';
import { loadCensus, provenance, writeData } from './census-query.mjs';

const DATA = new URL('../data/', import.meta.url);
const R = (f) => JSON.parse(readFileSync(new URL(f, DATA), 'utf8'));

// [slug, subjects in drawing order]: a pair stands adapter first, then the package it adapts
export const FAMILIES = [
  ['element', ['lit-ui-router']],
  ['server', ['lit-ui-router-ssr', 'ui-router-server']],
  ['runtime', ['ui-router-runtime']],
  ['stores', ['lit-ui-router-mobx', 'ui-router-mobx', 'lit-ui-router-signals', 'ui-router-signals', 'lit-ui-router-effect', 'ui-router-effect', 'ui-router-registry']],
  ['observers', ['ui-router-devtools', 'ui-router-otel']],
  ['location', ['ui-router-navigation-location-plugin']],
  ['lint', ['eslint-plugin-lit-ui-router']],
];

const snap = loadCensus();
const plate = R('census-plate.json'), mass = R('census-mass3b.json'), couplings = R('census-couplings.json');
const weather = R('census-weather.json'), shadow = R('census-shadow.json'), city = R('census-city.json');
for (const p of [plate, mass, couplings, weather, shadow, city]) {
  if (p.sha !== snap.sha) throw new Error(`census-slices: ${p.wasGeneratedBy} stands at ${p.sha}, the cabinet at ${snap.sha}`);
}

const byName = new Map(snap.members.map((m) => [m.name, m]));
const byDir = new Map(snap.members.map((m) => [m.dir, m]));
const isPkg = (m) => m.dir.startsWith('packages/');
const PUBLISHED = snap.members.filter((m) => isPkg(m) && !m.private).map((m) => m.name).sort();

// ---- the hand table, guarded --------------------------------------------------
const sliceOf = new Map();
for (const [slug, subjects] of FAMILIES) for (const s of subjects) {
  if (!PUBLISHED.includes(s)) throw new Error(`census-slices: ${slug} names ${s}, which is no published package at ${snap.sha}`);
  if (sliceOf.has(s)) throw new Error(`census-slices: ${s} is a subject of ${sliceOf.get(s)} and of ${slug}`);
  sliceOf.set(s, slug);
}
const homeless = PUBLISHED.filter((p) => !sliceOf.has(p));
if (homeless.length) throw new Error(`census-slices: ${homeless.join(', ')} ${homeless.length === 1 ? 'is' : 'are'} published and in no slice: add ${homeless.length === 1 ? 'it' : 'them'} to FAMILIES`);

// ---- the «ci» graph, package to package ---------------------------------------
const N = plate.graphNodes;
const edgeOf = new Map();
for (const [d, t] of plate.graphEdges) {
  const a = N[d], b = N[t];
  if (a.pkg === b.pkg) continue;
  const k = `${a.pkg}>${b.pkg}`;
  // the build edge reads best; any edge is evidence
  if (!edgeOf.has(k) || (a.task === 'build:types' && b.task === 'build:types')) edgeOf.set(k, `${a.pkg}#${a.task} → ${b.pkg}#${b.task}`);
}

// the packages/ members `name` builds on, nearest first: [name, hop, the member that declares it]
function kinOf(name) {
  const seen = new Map([[name, [0, null]]]), queue = [name];
  while (queue.length) {
    const at = queue.shift(), hop = seen.get(at)[0];
    for (const dep of byName.get(at).workspaceDeps) {
      const m = byName.get(dep);
      if (!m) throw new Error(`census-slices: ${at} declares ${dep}, which is no member`);
      if (!isPkg(m) || seen.has(dep)) continue;
      seen.set(dep, [hop + 1, at]);
      queue.push(dep);
    }
  }
  seen.delete(name);
  return seen;
}
const KIN = new Map(PUBLISHED.map((p) => [p, kinOf(p)]));

const peers = couplings.rows.filter((r) => r.kind === 'peer');
const peerOf = (a, b) => peers.find((r) => r.from === a && r.to === b);

// what binds two subjects of one slice: a peer contract, a declared dependency, or a shared @repo source
function bond(a, b) {
  for (const [x, y] of [[a, b], [b, a]]) {
    const p = peerOf(x, y);
    if (p) return { by: 'peer', cite: `${x} peers ${y} ${p.range}${p.optional ? ' (optional)' : ''}` };
  }
  for (const [x, y] of [[a, b], [b, a]]) {
    if (!byName.get(x).workspaceDeps.includes(y)) continue;
    const e = edgeOf.get(`${y}>${x}`);
    if (e) return { by: 'edge', cite: e };
  }
  const shared = [...KIN.get(a)].filter(([k]) => k.startsWith('@repo/') && KIN.get(b).has(k))
    .map(([k, [hop]]) => [k, hop + KIN.get(b).get(k)[0]]).sort((p, q) => p[1] - q[1] || (p[0] < q[0] ? -1 : 1));
  if (shared.length) return { by: 'source', cite: `both build on ${shared[0][0]}` };
  return null;
}

// ---- rooms: the city ruler's files, one row each ------------------------------
const code = new Map(snap.rows.map((r) => [r.path, r.code]));
const cityRow = new Map(city.rows.map((r) => [r.member, r]));
const shadowRow = new Map(shadow.rows.map((r) => [r.member, r]));
const roomsOf = (name) => {
  const { dir } = byName.get(name), sv = shadowRow.get(dir), want = cityRow.get(dir);
  if (!sv || !want) throw new Error(`census-slices: ${name} has no row in census-shadow or census-city`);
  const dark = new Set(sv.shadow ?? []);
  const rows = weather.rows.filter((r) => r.member === dir).map((r) => {
    const path = r.path.slice(dir.length + 1), sloc = code.get(r.path);
    if (sloc === undefined) throw new Error(`census-slices: ${r.path} is in census-weather and not in census-files`);
    return { pkg: name, path, spec: r.spec, sloc, touches: r.touches, first: r.first, last: r.last, ...(r.spec ? {} : { lit: !dark.has(path) }) };
  });
  const src = rows.filter((r) => !r.spec), spec = rows.filter((r) => r.spec);
  const sum = (xs) => xs.reduce((a, r) => a + r.sloc, 0);
  const got = [src.length, sum(src), spec.length, sum(spec)], cityHas = [want.srcFiles, want.srcSloc, want.specFiles, want.specSloc];
  if (got.join() !== cityHas.join()) throw new Error(`census-slices: ${name}'s rooms come to ${got.join(' / ')} and census-city holds ${cityHas.join(' / ')}`);
  const stray = [...dark].filter((p) => !src.some((r) => r.path === p));
  if (stray.length) throw new Error(`census-slices: census-shadow names ${stray.join(', ')} in ${name}, which is no source room`);
  // largest first, the order the plan is cut in; the path breaks a tie
  const order = (a, b) => b.sloc - a.sloc || (a.path < b.path ? -1 : 1);
  return [...src.sort(order), ...spec.sort(order)];
};

// ---- the tools a subject's own task runs, off the cites -----------------------
const toolsOf = (name) => {
  const out = new Map();
  for (const r of mass.rows.filter((q) => q.pkg === name)) for (const c of r.cites) {
    const m = /^(tools\/[^/]+)\//.exec(c);
    if (!m) continue;
    const tool = byDir.get(m[1]);
    if (!tool) throw new Error(`census-slices: ${r.id} cites ${c}, and ${m[1]} is no member`);
    if (!out.has(tool.name)) out.set(tool.name, []);
    out.get(tool.name).push({ task: r.task, cite: c });
  }
  return out;
};

// ---- everything a subject's pull-request lane reaches, for the one undrawn line ----
const deps = N.map(() => []);
for (const [d, t] of plate.graphEdges) deps[t].push(d);
const idx = new Map(N.map((n, i) => [`${n.pkg}#${n.task}`, i]));
const reachOf = (name) => {
  const root = idx.get(`${name}#ci:pull_request`);
  if (root === undefined) throw new Error(`census-slices: ${name} has no ci:pull_request node on census-plate`);
  const seen = new Set([root]), stack = [root], out = new Set();
  while (stack.length) for (const j of deps[stack.pop()]) {
    if (seen.has(j)) continue;
    seen.add(j); stack.push(j);
    if (byName.has(N[j].pkg)) out.add(N[j].pkg);
  }
  return out;
};
const REACH = new Map(PUBLISHED.map((p) => [p, reachOf(p)]));
const EVERYWHERE = [...REACH.get(PUBLISHED[0])].filter((m) => PUBLISHED.every((p) => p === m || REACH.get(p).has(m)));

// ---- one slice ------------------------------------------------------------------
const rows = [], bonds = [], rooms = [], slices = [];
for (const [slug, subjects] of FAMILIES) {
  for (let i = 0; i < subjects.length; i++) for (let j = i + 1; j < subjects.length; j++) {
    const b = bond(subjects[i], subjects[j]);
    if (!b) throw new Error(`census-slices: ${subjects[i]} and ${subjects[j]} stand in ${slug} and share no peer contract, declared dependency, or @repo source`);
    bonds.push({ slice: slug, a: subjects[i], b: subjects[j], ...b });
  }
  const kin = new Map(), tools = new Map();
  for (const s of subjects) {
    for (const [k, [hop, parent]] of KIN.get(s)) {
      if (subjects.includes(k)) continue;
      const edge = edgeOf.get(`${k}>${parent}`);
      if (!edge) throw new Error(`census-slices: ${parent} declares ${k} and no edge of the «ci» graph runs from ${k} to ${parent}`);
      const row = kin.get(k) ?? { hop, edge, by: [], peers: [] };
      if (hop < row.hop) Object.assign(row, { hop, edge });
      row.by.push(s);
      const p = peerOf(s, k);
      if (p) row.peers.push(`${s} ${p.range}${p.optional ? ' (optional)' : ''}`);
      kin.set(k, row);
    }
    for (const [t, runs] of toolsOf(s)) {
      const row = tools.get(t) ?? { by: [], runs: [], tasks: [], cites: [] };
      row.by.push(s);
      row.runs.push([s, [...new Set(runs.map((r) => r.task))].sort()]);
      for (const { task, cite } of runs) {
        if (!row.tasks.includes(task)) row.tasks.push(task);
        if (!row.cites.includes(cite)) row.cites.push(cite);
      }
      tools.set(t, row);
    }
  }
  let src = 0, spec = 0, srcSloc = 0, specSloc = 0;
  for (const s of subjects) {
    const mine = roomsOf(s);
    rooms.push(...mine);
    const c = cityRow.get(byName.get(s).dir);
    src += c.srcFiles; spec += c.specFiles; srcSloc += c.srcSloc; specSloc += c.specSloc;
    rows.push({ slice: slug, kind: 'subject', name: s, dir: byName.get(s).dir, rooms: mine.length });
  }
  const sortKin = [...kin].sort((a, b) => a[1].hop - b[1].hop || (a[0] < b[0] ? -1 : 1));
  for (const [k, r] of sortKin) {
    rows.push({ slice: slug, kind: 'kin', name: k, dir: byName.get(k).dir, hop: r.hop, edge: r.edge, by: r.by, ...(r.peers.length ? { peers: r.peers } : {}), ...(sliceOf.has(k) ? { home: sliceOf.get(k) } : {}) });
  }
  const sortTools = [...tools].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  for (const [t, r] of sortTools) rows.push({ slice: slug, kind: 'tool', name: t, dir: byName.get(t).dir, by: r.by, runs: r.runs, tasks: r.tasks.sort(), cites: r.cites.sort() });

  // the rest of what the subjects' lanes reach: members drawn nowhere on this slice
  const drawn = new Set([...subjects, ...kin.keys(), ...tools.keys()]);
  const reached = new Set(subjects.flatMap((s) => [...REACH.get(s)]));
  const undrawn = [...reached].filter((m) => !drawn.has(m));
  slices.push({
    slug, subjects, kin: sortKin.map(([k]) => k), tools: sortTools.map(([t]) => t),
    srcFiles: src, srcSloc, specFiles: spec, specSloc, rooms: src + spec,
    undrawn: undrawn.length, everywhere: undrawn.filter((m) => EVERYWHERE.includes(m)).length,
  });
}

// every kin and tool row stands on its evidence, and no tool is ever a subject
for (const r of rows) {
  if (r.kind === 'kin' && !r.edge) throw new Error(`census-slices: kin ${r.name} of ${r.slice} carries no plate edge`);
  if (r.kind === 'tool' && !r.cites.length) throw new Error(`census-slices: tool ${r.name} of ${r.slice} carries no cite`);
  if (r.kind === 'subject' && !byName.get(r.name).dir.startsWith('packages/')) throw new Error(`census-slices: ${r.name} is a subject and no package`);
}
const total = (k) => slices.reduce((a, s) => a + s[k], 0);
const pub = city.rows.filter((r) => PUBLISHED.includes(byDir.get(r.member).name));
const want = (k) => pub.reduce((a, r) => a + r[k], 0);
for (const k of ['srcFiles', 'srcSloc', 'specFiles', 'specSloc']) {
  if (total(k) !== want(k)) throw new Error(`census-slices: the slices hold ${total(k)} ${k} and census-city's published rows ${want(k)}`);
}
if (rooms.length !== total('rooms')) throw new Error(`census-slices: ${rooms.length} room rows against ${total('rooms')} counted`);

for (const s of slices) {
  console.log(s.slug.padEnd(10), `${s.subjects.length} subjects`, `${s.rooms} rooms`.padStart(10), `${s.srcSloc} src sloc`.padStart(15), `kin ${s.kin.length}`, `tools ${s.tools.length}`, `undrawn ${s.undrawn} (${s.everywhere} everywhere)`);
}
console.log('TOTAL', slices.length, 'slices ·', PUBLISHED.length, 'subjects ·', rooms.length, 'rooms ·', total('srcSloc'), 'src sloc');

writeData('census-slices.json', {
  ...provenance(snap, 'www/atlas.lit-ui-router.dev/generator/census-slices.mjs'),
  used: `www/atlas.lit-ui-router.dev/data/census-{files,plate,mass3b,couplings,weather,shadow,city}.json @ ${snap.sha}`,
  published: PUBLISHED.length,
  everywhere: EVERYWHERE.sort(),
  slices, bonds, rows, rooms,
}, ['slices', 'bonds', 'rows', 'rooms']);
