// Two-machine probe behind sheet 2G (tier T3): where each published package stands between
// @uirouter/core and ui-router-runtime, read from what its EMITTED files import.  Measured inside a
// materialized, installed archive of the cabinet's sha with every public member's js and types built,
// because a checkout's dist/ can be stale.  Peer ties come from census-couplings.json and consumers from
// census-builds.json, so the plate cannot disagree with its siblings; the registry and the tracker are live reads.
// Writes www/atlas.lit-ui-router.dev/data/census-machines.json, or into $ATLAS_PLATE_OUT when that is set.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { DATA_DIR, ROOT, installDeps, materialize, refFromArgv } from './basis.mjs';
import { compactJson, loadCensus, writeData } from './census-query.mjs';

const fail = (msg) => { throw new Error(`census-machines: ${msg}`); };
const plateOf = (f) => JSON.parse(readFileSync(join(DATA_DIR, f), 'utf8'));
const run = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT, maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'inherit'] }).toString();
const uniq = (xs) => [...new Set(xs)].sort();

const CABINET = loadCensus();
const COUPLINGS = plateOf('census-couplings.json'), DOORS = plateOf('census-doors.json'), BUILDS = plateOf('census-builds.json');
const BRICKS = plateOf('census-bricks.json'), NPM = plateOf('census-npm.json');
const PINNED = !process.argv.slice(2).includes('--ref');
for (const [name, p] of Object.entries({ COUPLINGS, DOORS, BUILDS, BRICKS, NPM }))
  if (PINNED && p.sha !== CABINET.sha) fail(`the ${name} plate is at ${p.sha} and the cabinet at ${CABINET.sha}; run its probe first`);

const CORE = '@uirouter/core', RUNTIME = 'ui-router-runtime';
const MACHINES = { core: CORE, runtime: RUNTIME };
const machineOf = (spec) => Object.keys(MACHINES).find((k) => spec === MACHINES[k] || spec.startsWith(`${MACHINES[k]}/`)) ?? null;

const basis = materialize(PINNED ? CABINET.sha : refFromArgv());
process.on('exit', () => basis.cleanup());
const { turbo } = installDeps(basis);
const members = CABINET.members.filter((m) => !m.private);
execFileSync(turbo, ['run', 'build:js', 'build:types', ...members.map((m) => `--filter=${m.name}`)],
  { cwd: basis.dir, stdio: ['ignore', 2, 2], maxBuffer: 1 << 26 });

// the ref's own TypeScript with the classic parser, from the package that pins it
const ts = createRequire(join(basis.dir, 'packages', 'ui-router-runtime', 'package.json'))('typescript');

// ---- one file's imports: [{ spec, names, dynamic }], comments never counted ----
const named = (els) => els.map((e) => (e.propertyName ?? e.name).text);
const clauseNames = (c) => {
  if (!c) return ['(side effect)'];
  const b = c.namedBindings;
  return [...(c.name ? ['default'] : []), ...(b && ts.isNamespaceImport(b) ? ['*'] : []), ...(b && ts.isNamedImports(b) ? named(b.elements) : [])];
};
const importOf = (n) => {
  if (ts.isImportDeclaration(n)) return { spec: n.moduleSpecifier.text, names: clauseNames(n.importClause) };
  if (ts.isExportDeclaration(n) && n.moduleSpecifier) return { spec: n.moduleSpecifier.text, names: n.exportClause && ts.isNamedExports(n.exportClause) ? named(n.exportClause.elements) : ['*'] };
  if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument)) return { spec: n.argument.literal.text, names: [n.qualifier?.getText() ?? '*'] };
  if (ts.isModuleDeclaration(n) && ts.isStringLiteral(n.name)) return { spec: n.name.text, names: ['(augmentation)'] };
  if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) return { spec: n.arguments[0].text, names: ['(dynamic)'], dynamic: true };
  return null;
};
const parse = (file, text) => ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
const visit = (node, f) => { f(node); ts.forEachChild(node, (c) => visit(c, f)); };
const importsIn = (file, text = readFileSync(file, 'utf8')) => {
  const out = [];
  visit(parse(file, text), (n) => { const i = importOf(n); if (i) out.push(i); });
  return out;
};
const transpiled = (file) => ts.transpileModule(readFileSync(file, 'utf8'), { fileName: file, compilerOptions: { target: 99, module: 99, isolatedModules: true, experimentalDecorators: true } }).outputText;

const walk = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)])) : []);

// ---- a package's ties, read over every emitted file ----
const tiesIn = (dir, files) => Object.fromEntries(Object.keys(MACHINES).map((k) => {
  const hits = files.map((f) => ({ file: relative(dir, f), names: importsIn(f).filter((i) => machineOf(i.spec) === k).flatMap((i) => i.names) })).filter((h) => h.names.length);
  return [k, { files: hits.map((h) => h.file), names: uniq(hits.flatMap((h) => h.names)) }];
}));

// ---- a package's doors: what each export's own import graph reaches, static and dynamic ----
const targetOf = (v, cond) => (typeof v === 'string' ? v : v?.[cond] ?? null);
const resolveFrom = (file, spec, dts) => {
  const p = join(dirname(file), spec);
  return dts ? p.replace(/\.js$/, '.d.ts') : p;
};
// a runtime specifier as the door it opens: the bare name is ".", a subpath "./<subpath>"
const doorOf = (spec) => (spec === RUNTIME ? '.' : `./${spec.slice(RUNTIME.length + 1)}`);
const reachOf = (entry, dts, opens = null) => {
  const seen = new Set(), hits = new Set(), queue = [entry];
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    if (!existsSync(f)) fail(`${f} is imported and was not emitted`);
    for (const i of importsIn(f)) {
      if (i.spec.startsWith('.')) queue.push(resolveFrom(f, i.spec, dts));
      else if (machineOf(i.spec)) {
        hits.add(machineOf(i.spec));
        if (machineOf(i.spec) === 'runtime') opens?.add(doorOf(i.spec));
      }
    }
  }
  return [...hits].sort();
};
// the exports npm serves: a manifest that points at src/ in the workspace swaps them in publishConfig
const doorsOf = (dir, pkg) => Object.entries(pkg.publishConfig?.exports ?? pkg.exports ?? {}).flatMap(([door, v]) => {
  const js = targetOf(v, 'default');
  if (door === './package.json' || door.includes('*') || !/\.js$/.test(js ?? '')) return [];
  const types = targetOf(v, 'types') ?? js.replace(/\.js$/, '.d.ts');
  const opens = new Set();
  const reach = reachOf(join(dir, js), false, opens);
  return [{ door, js: reach, dts: reachOf(join(dir, types), true), ...(opens.size ? { opens: [...opens].sort() } : {}) }];
});

// ---- specs that put the runtime under test: a surviving import or literal names it, or one of lit-ui-router's doors onto it ----
const RUNTIME_SPEC = /^(ui-router-runtime(\/[\w/-]+)?|lit-ui-router\/runtime[\w/-]*|\.\.\/runtime(-\w+)?\.js)$/;
const RUNTIME_TEXT = /['"]ui-router-runtime(\/[\w/-]+)?['"]/;
const countTests = (sf) => {
  let n = 0;
  visit(sf, (x) => {
    if (!ts.isCallExpression(x) || (ts.isCallExpression(x.parent) && x.parent.expression === x)) return;
    let e = x.expression;
    while (ts.isPropertyAccessExpression(e) || ts.isCallExpression(e)) e = e.expression;
    if (ts.isIdentifier(e) && ['it', 'test'].includes(e.text)) n++;
  });
  return n;
};
const specsOf = (m) => {
  const files = basis.files.filter((f) => f.startsWith(`${m.dir}/`) && /\.(spec|test)\.ts$/.test(f)).filter((f) => {
    if (m.name === RUNTIME) return true;
    const js = transpiled(join(basis.dir, f));
    return RUNTIME_TEXT.test(js) || importsIn(f, js).some((i) => RUNTIME_SPEC.test(i.spec));
  });
  return { files: files.map((f) => f.slice(m.dir.length + 1)), tests: files.reduce((s, f) => s + countTests(parse(f, readFileSync(join(basis.dir, f), 'utf8'))), 0) };
};

// ---- the stand, strongest tie first; one function over two readings of the same package ----
const RULE = [
  'machine: the package is ui-router-runtime',
  'both: its emitted js loads both machines',
  'value: its emitted js loads core and not the runtime',
  'types: its emitted js loads neither and its declarations name core, alone or beside the runtime',
  'either: its js and declarations name neither, and one of its specs runs on the runtime',
  'none: no peer range on either machine, no load, and no such spec',
];
const standOf = (name, { js, dts, specs, peered }) => {
  if (name === RUNTIME) return 'machine';
  if (js.includes('core') && js.includes('runtime')) return 'both';
  if (js.includes('core')) return 'value';
  if (js.includes('runtime')) return null;
  if (dts.includes('core')) return 'types';
  if (dts.includes('runtime')) return null;
  if (specs) return 'either';
  return peered ? null : 'none';
};

const peerOf = (from, to) => {
  const r = COUPLINGS.rows.find((x) => x.from === from && x.to === to && x.kind === 'peer');
  return r ? { tie: r.optional ? 'optional' : 'required', range: r.range } : { tie: 'none', range: null };
};
const rows = members.map((m) => {
  const dir = join(basis.dir, m.dir), dist = join(dir, 'dist');
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const emitted = walk(dist).filter((f) => /\.(js|d\.ts)$/.test(f));
  const isTwin = (f) => relative(dist, f).startsWith('development/');
  const jsFiles = emitted.filter((f) => f.endsWith('.js') && !isTwin(f)), dtsFiles = emitted.filter((f) => f.endsWith('.d.ts') && !isTwin(f));
  if (!jsFiles.length || !dtsFiles.length) fail(`${m.name} emitted ${jsFiles.length} js and ${dtsFiles.length} declaration files`);
  const js = tiesIn(dir, jsFiles), dts = tiesIn(dir, dtsFiles);
  // the development build is the same modules with longer messages: a machine only one of the two loads would split the stand
  const twins = emitted.filter((f) => f.endsWith('.js') && isTwin(f));
  if (twins.length) {
    const t = tiesIn(dir, twins);
    for (const k of Object.keys(MACHINES)) if (t[k].names.join() !== js[k].names.join()) fail(`${m.name}'s development build loads [${t[k].names}] of ${k} and its production build [${js[k].names}]`);
  }
  const doors = doorsOf(dir, pkg);
  const priced = DOORS.rows.filter((r) => r.pkg === m.name).map((r) => r.door);
  if (doors.map((d) => d.door).sort().join() !== [...priced].sort().join()) fail(`${m.name} opens [${doors.map((d) => d.door)}] here and [${priced}] in census-doors.json`);
  const peer = { core: peerOf(m.name, CORE), runtime: peerOf(m.name, RUNTIME) };
  const specs = specsOf(m);
  const peered = Object.values(peer).some((p) => p.tie !== 'none');
  const loads = (ties) => Object.keys(MACHINES).filter((k) => ties[k].files.length);
  const byFiles = standOf(m.name, { js: loads(js), dts: loads(dts), specs: specs.files.length, peered });
  const byDoors = standOf(m.name, { js: uniq(doors.flatMap((d) => d.js)), dts: uniq(doors.flatMap((d) => d.dts)), specs: specs.files.length, peered });
  if (!byFiles) fail(`${m.name} stands nowhere the rule names: js [${loads(js)}], declarations [${loads(dts)}], ${specs.files.length} runtime specs, peers ${JSON.stringify(peer)}; seat the newcomer`);
  if (byFiles !== byDoors) fail(`${m.name} stands ${byFiles} by its files and ${byDoors} by its doors`);
  return { name: m.name, version: m.version, stand: byFiles, peer, js, dts, doors, specs };
});
{
  const count = (tie) => rows.filter((r) => r.peer.core.tie === tie).length;
  const plate = COUPLINGS.rows.filter((r) => r.kind === 'peer' && r.to === CORE);
  if (rows.length !== COUPLINGS.totals.published || count('required') !== plate.filter((r) => !r.optional).length || count('optional') !== plate.filter((r) => r.optional).length)
    fail(`${rows.length} members, ${count('required')} required and ${count('optional')} optional core peers, against census-couplings.json's ${COUPLINGS.totals.published} and ${plate.length}`);
}

// ---- the bridge: a location the runtime's README takes from a package built for core, under one name on a door of each ----
const exportsIn = (file) => {
  const out = [];
  visit(parse(file, readFileSync(file, 'utf8')), (n) => {
    if (ts.isExportDeclaration(n) && n.exportClause && ts.isNamedExports(n.exportClause)) out.push(...n.exportClause.elements.map((e) => e.name.text));
    if (n.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) out.push(...(n.declarationList?.declarations ?? [n]).map((d) => d.name?.text));
  });
  return out;
};
const bridge = (() => {
  const dirOf = (name) => join(basis.dir, members.find((m) => m.name === name)?.dir ?? fail(`the runtime's README takes a location from ${name}, which is not published`));
  const file = `${members.find((m) => m.name === RUNTIME).dir}/README.md`, readme = readFileSync(join(basis.dir, file), 'utf8');
  const says = [...readme.matchAll(/^`(\w+)` is the runtime's counterpart to `([\w-]+)` \([^.`()]* for `@uirouter\/core` (\d+)\)\./gm)];
  if (says.length !== 1) fail(`${file} says ${says.length} times that a location is core's, from a package; the bridge reads one`);
  const [sentence, name, from, major] = says[0];
  const doorOf = (pkgName) => {
    const dir = dirOf(pkgName), pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    const open = Object.entries(pkg.publishConfig?.exports ?? pkg.exports).filter(([d, v]) => d !== './compat' && targetOf(v, 'types')?.endsWith('.d.ts') && exportsIn(join(dir, targetOf(v, 'types'))).includes(name)).map(([d]) => d);
    return open.length === 1 ? open[0] : fail(`${pkgName} exports ${name} from [${open}]; the bridge names one door`);
  };
  // neither package's emitted files load the other's
  const loads = (a, b) => walk(join(dirOf(a), 'dist')).filter((f) => /\.(js|d\.ts)$/.test(f)).filter((f) => importsIn(f).some((i) => i.spec === b || i.spec.startsWith(`${b}/`))).length;
  return { export: name, core: major, package: from, door: doorOf(from), runtimeDoor: doorOf(RUNTIME), source: { file, says: sentence }, loads: { runtime: loads(from, RUNTIME), package: loads(RUNTIME, from) } };
})();

// ---- the machines ----
const pick = (plate, name, file) => plate.rows.find((r) => r.name === name) ?? fail(`${file} has no ${name} row`);
const machines = Object.entries(MACHINES).map(([key, name]) => {
  const n = pick(NPM, name, 'census-npm.json'), b = pick(BRICKS, name, 'census-bricks.json');
  return { key, name, version: b.version, latest: n.version, published: n.published, created: n.created, doors: rows.find((r) => r.name === name)?.doors.length ?? null, files: b.files, sloc: b.sloc };
});

// ---- the consumers: what each declares, and what its own source imports ----
const appSha = BUILDS.basis.atlasApp.sha;
const app = materialize(appSha);
process.on('exit', () => app.cleanup());
const SOURCE = /\.(ts|tsx|mts|js|mjs|vue)$/, ASIDE = /(^|\/)(node_modules|dist|generated|\.vitepress\/cache)\//;
const scriptsOf = (f, text) => (f.endsWith('.vue') ? [...text.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((x) => x[1]).join('\n') : text);
const consumers = BUILDS.withAtlas.consumers.map((c) => {
  const tree = c.kind === 'atlas-app' ? app : basis;
  const files = tree.files.filter((f) => f.startsWith(`${c.dir}/`) && SOURCE.test(f) && !ASIDE.test(f.slice(c.dir.length + 1)));
  if (!files.length) fail(`${c.name} has no source under ${c.dir}`);
  const specs = files.flatMap((f) => importsIn(f, scriptsOf(f, readFileSync(join(tree.dir, f), 'utf8'))).map((i) => i.spec));
  const declares = { core: c.runtimes.includes(CORE), runtime: c.pinned.includes(RUNTIME) };
  const imports = { core: specs.some((s) => machineOf(s) === 'core'), runtime: specs.some((s) => machineOf(s) === 'runtime' || s.startsWith('lit-ui-router/runtime')) };
  const carries = declares.core && declares.runtime ? 'both' : declares.core ? 'core' : declares.runtime ? 'runtime' : 'none';
  // the runtime doors its own source names, and the lit-ui-router doors it names that load the runtime
  const doors = uniq(specs.filter((s) => machineOf(s) === 'runtime').map(doorOf)).sort();
  const via = uniq(specs.filter((s) => s.startsWith('lit-ui-router/runtime')).map((s) => `./${s.slice('lit-ui-router/'.length)}`)).sort();
  return { name: c.name, kind: c.kind, carries, declares, imports, ...(imports.runtime ? { doors, via } : {}) };
});

// ---- the registry: every runtime release up to the cabinet's commit, and the lit-ui-router release that opened the door ----
const UNTIL = Date.parse(basis.commitDate);
const packument = async (name) => {
  const res = await fetch(`https://registry.npmjs.org/${name}`);
  return res.ok ? res.json() : fail(`the registry answered ${res.status} for ${name}`);
};
const stable = (p) => Object.keys(p.versions).filter((v) => !v.includes('-') && Date.parse(p.time[v]) <= UNTIL).sort((a, b) => Date.parse(p.time[a]) - Date.parse(p.time[b]));
const rt = await packument(RUNTIME), lit = await packument('lit-ui-router');
const releases = stable(rt).map((v) => ({ version: v, published: rt.time[v] }));
const opened = stable(lit).find((v) => lit.versions[v].exports?.['./runtime']) ?? fail('no lit-ui-router release exports ./runtime');

// ---- the tracker: the rollout board and the groundwork, each a parent issue and its direct sub-issues ----
const gh = (...args) => JSON.parse(run('gh', args));
const REPO = gh('repo', 'view', '--json', 'nameWithOwner').nameWithOwner;
const pages = (path) => gh('api', '--paginate', '--slurp', `repos/${REPO}/${path}`).flat();
const NAMES = members.map((m) => m.name);
// a sub-issue belongs to the package its conventional title scopes, else to the package its milestone releases
const packageOf = (i) => [i.title.match(/^\w+\(([^)]+)\)!?:/)?.[1], i.milestone?.title.replace(/@[^@]+$/, '')].find((n) => NAMES.includes(n)) ?? null;
const boardOf = (number) => {
  const parent = gh('api', `repos/${REPO}/issues/${number}`);
  const subs = pages(`issues/${number}/sub_issues?per_page=100`);
  if (subs.length !== parent.sub_issues_summary.total) fail(`#${number} says ${parent.sub_issues_summary.total} sub-issues and lists ${subs.length}`);
  return {
    number, title: parent.title, state: parent.state, createdAt: parent.created_at, total: subs.length, closed: subs.filter((i) => i.state === 'closed').length,
    issues: subs.map((i) => ({ number: i.number, package: packageOf(i), state: i.state, createdAt: i.created_at, closedAt: i.closed_at, milestone: i.milestone?.title ?? null, title: i.title })).sort((a, b) => a.number - b.number),
  };
};
const rollout = boardOf(2636), groundwork = boardOf(2667);
const cited = uniq([...rollout.issues, ...groundwork.issues].map((i) => i.milestone).filter(Boolean));
const milestones = pages('milestones?state=all&per_page=100').filter((m) => cited.includes(m.title)).map((m) => ({ title: m.title, state: m.state, open: m.open_issues, closed: m.closed_issues })).sort((a, b) => a.title.localeCompare(b.title));
if (milestones.length !== cited.length) fail(`${cited.length} milestones cited and ${milestones.length} read`);

const tally = (key, xs) => Object.fromEntries(uniq(xs.map((x) => x[key])).map((k) => [k, xs.filter((x) => x[key] === k).length]));
const totals = {
  members: rows.length, stand: tally('stand', rows), coreRequired: rows.filter((r) => r.peer.core.tie === 'required').length, coreOptional: rows.filter((r) => r.peer.core.tie === 'optional').length,
  loadCore: rows.filter((r) => r.js.core.files.length).length, loadRuntime: rows.filter((r) => r.js.runtime.files.length).length, runtimePeers: rows.filter((r) => r.peer.runtime.tie !== 'none').length,
  consumers: consumers.length, carries: tally('carries', consumers), releases: releases.length,
};

for (const r of rows) console.log(r.name.padEnd(38), r.version.padEnd(8), r.stand.padEnd(8), `peer ${r.peer.core.tie}/${r.peer.runtime.tie}`.padEnd(24), `js ${r.js.core.names.length} names in ${r.js.core.files.length}`.padEnd(20), `dts ${r.dts.core.files.length}`.padEnd(8),
  `specs ${r.specs.files.length}/${r.specs.tests}`.padEnd(14), `doors ${r.doors.filter((d) => d.js.includes('core')).length}/${r.doors.filter((d) => d.js.includes('runtime')).length}/${r.doors.filter((d) => !d.js.length).length}`, r.js.core.names.join(' '));
for (const c of consumers) console.log(c.name.padEnd(34), c.carries.padEnd(8), JSON.stringify(c.imports));
console.log(JSON.stringify(bridge));
console.log(JSON.stringify(totals), opened, lit.time[opened], releases.map((r) => `${r.version} ${r.published}`).join(' · '));
for (const b of [rollout, groundwork]) console.log(`#${b.number} ${b.closed}/${b.total} closed`, b.issues.map((i) => `${i.number}:${i.package}:${i.state}:${i.milestone}`).join(' '));

const plate = {
  ref: PINNED ? CABINET.ref : basis.ref,
  sha: basis.sha,
  commitDate: basis.commitDate,
  generatedAtTime: new Date().toISOString(),
  wasGeneratedBy: 'www/atlas.lit-ui-router.dev/generator/census-machines.mjs',
  used: `git archive ${PINNED ? CABINET.ref : basis.ref} @ ${basis.sha} + pnpm install --frozen-lockfile --silent (mise-provisioned pnpm) + turbo run build:js build:types --filter <each public member>, imports parsed from dist; the atlas app at ${appSha}; peers from census-couplings.json, doors checked against census-doors.json, consumers from census-builds.json; registry.npmjs.org; gh api repos/${REPO}/issues, milestones`,
  wasAssociatedWith: ['pnpm (mise-provisioned)', 'turbo', `typescript@${ts.version}`, 'npm', 'gh (GitHub REST)'],
  rule: RULE,
  totals,
  machines,
  members: rows,
  consumers,
  releases,
  bridge,
  door: { package: 'lit-ui-router', export: './runtime', version: opened, published: lit.time[opened] },
  tracker: { readAt: new Date().toISOString(), rollout, groundwork, milestones },
};
const LISTS = ['rule', 'machines', 'members', 'consumers', 'releases', 'tracker.milestones', 'tracker.rollout.issues', 'tracker.groundwork.issues'];
if (process.env.ATLAS_PLATE_OUT) writeFileSync(join(process.env.ATLAS_PLATE_OUT, 'census-machines.json'), compactJson(plate, LISTS));
else writeData('census-machines.json', plate, LISTS);
