// Sheet 3 census, ported onto the pipeline (INITIATIVES.md I2): a QUERY over
// the master per-file snapshot.  The pool is derived from the snapshot's
// workspace-derived members — packages/apps/tools, src/ when a member has one,
// the member root otherwise; docs and examples stay out of the yard.  The
// INSTRUMENT groupings below are editorial pattern rules (first match wins);
// files no rule claims are printed LOUDLY as orphans.
// Counted: authored .ts/.tsx/.js/.jsx/.mjs excluding *.d.ts, *.test-d.ts,
// *.{spec,test}.*, typedoc stubs, and test/generated dirs.
// sloc = scc `Code` from the snapshot.
import { basename } from 'node:path';
import { loadCensus, provenance, writeData } from './census-query.mjs';

const snap = loadCensus();
const EXT = /\.(tsx?|jsx?|mjs)$/;
const SKIP_FILE = (f) =>
  /\.d\.ts$/.test(f) || /\.test-d\.ts$/.test(f) || /\.(spec|test)\./.test(f) || /\.typedoc\./.test(f);
const SKIP_SEG = new Set(['specs', 'test', 'tests', '__tests__', '__test__', 'node_modules', 'dist', 'fixtures', '.wrangler', '.vitepress']);

const POOLED = snap.members
  .filter((m) => /^(packages|apps|tools)\//.test(m.dir))
  .map((m) => {
    const base = snap.rows.some((r) => r.path.startsWith(`${m.dir}/src/`)) ? `${m.dir}/src/` : `${m.dir}/`;
    return [m, snap.rows.filter((r) => {
      if (!r.path.startsWith(base)) return false;
      const rel = r.path.slice(m.dir.length + 1);
      if (!EXT.test(rel) || SKIP_FILE(basename(rel))) return false;
      return !rel.split('/').slice(0, -1).some((seg) => SKIP_SEG.has(seg));
    })];
  });
const POOL = POOLED.flatMap(([, files]) => files);

// instrument -> ordered match rules (first match wins, so order matters)
const INSTRUMENTS = [
  ['src — packages/*/src', [/^packages\//]],
  ['build — @tools/oxc-emit', [/^tools\/oxc-emit\//]],
  ['pack — packPublishTarball', [/^tools\/release\/src\/checks\/(check-pack|check-packed-manifest|tarball|cache-paths)/, /^tools\/release\/src\/steps\/(pack-all|pack-publish|strip-manifest|release-pack)/]],
  ['published-diff', [/^tools\/release\/src\/checks\/(check-published-diff|published-versions|resolve-published)/]],
  ['check:exports', [/^tools\/release\/src\/checks\/check-exports/]],
  ['peer-floor tier-1', [/^tools\/release\/src\/checks\/peer-floor-check-runs/]],
  ['peer-floor tier-2', [/^tools\/release\/src\/steps\/release-peer-floor-gate/, /^tools\/compat-guards\/src\/floor-(guard|legs)\./]],
  ['docs deploy watch', [/^tools\/release\/src\/checks\/workers-builds-check-runs/, /^tools\/workers-builds\//, /^tools\/cloudflare-api\//]],
  ['publish — release-it', [/^tools\/release\//, /^tools\/release-config\//, /^tools\/release-ledger\//, /^tools\/changelog\//]],
  ['compat-guards', [/^tools\/compat-guards\//]],
  ['dts-backtest', [/^tools\/dts-backtest\//]],
  ['tests — vitest harness', [/^tools\/lit-test-env\//, /^tools\/happy-dom\//, /^tools\/wintercg-globals\//, /^tools\/router-oracle\//]],
  ['anti-slop — vendored oxlint rules', [/^tools\/oxlint-anti-slop\//]],
  ['lint & probe fleet', [/^tools\/lit-template-lint\//, /^tools\/lint-elements\//, /^tools\/eslint\//, /^tools\/eslint-ts-parser\//, /^tools\/embed-heights\//, /^tools\/bundle-probe\//, /^tools\/vue-check\//, /^tools\/lcov-rebase\//, /^tools\/crap\//, /^tools\/build_and_test\//, /^tools\/a11y\//, /^tools\/ci-logs\//, /^tools\/doc-example-check\//, /^tools\/md-content-mapper\//, /^tools\/turbo-summary\//, /^tools\/postcss-lit-html\//]],
  ['repo checks — graph edges, task inputs, knip, patches', [/^tools\/repo-checks\//]],
  ['bootstrap — pre-install manifest reads', [/^tools\/bootstrap\//]],
  ['@tools/shared', [/^tools\/shared\//, /^tools\/cli\//, /^tools\/pnpm\//]],
  ['typedoc plugin', [/^tools\/typedoc-plugin/]],
  ['e2e — playwright', [/^apps\/sample-app-lit-e2e\//]],
  ['sample apps', [/^apps\//]],
];

// a rule that names no tracked path has rotted (a rename drops its files into a broader slab)
for (const [n, rules] of INSTRUMENTS) for (const r of rules) {
  if (!snap.rows.some((f) => r.test(f.path))) throw new Error(`census-yard: ${n} rule ${r} matches no tracked path — relocate it`);
}

const acc = new Map(INSTRUMENTS.map(([n]) => [n, { files: 0, sloc: 0 }]));
const orphans = [];
for (const f of POOL) {
  const hit = INSTRUMENTS.find(([, rules]) => rules.some((r) => r.test(f.path)));
  if (!hit) { orphans.push(f.path); continue; }
  const a = acc.get(hit[0]);
  a.files++;
  a.sloc += f.code;
}

const rows = [];
for (const [n] of INSTRUMENTS) {
  const a = acc.get(n);
  rows.push([n, a.files, a.sloc]);
  console.log(n.padEnd(30), String(a.files).padStart(4), String(a.sloc).padStart(7));
}
console.log('orphans', orphans.length, orphans.join(' '));
// a file no rule claims is a member the yard has not been taught
if (orphans.length) throw new Error(`census-yard: ${orphans.length} file(s) no instrument claims — ${[...new Set(orphans.map((p) => p.split('/').slice(0, 2).join('/')))].join(', ')}`);
console.log('TOTAL', rows.reduce((a, r) => a + r[1], 0), 'files', rows.reduce((a, r) => a + r[2], 0), 'sloc');
console.log(JSON.stringify(rows));

// the material's row, split by the member each file stands in: sheet 3 draws one tower per package
const SRC = INSTRUMENTS[0];
const packages = POOLED
  .map(([m, files]) => [m, files.filter((f) => INSTRUMENTS.find(([, rules]) => rules.some((r) => r.test(f.path))) === SRC)])
  .filter(([, files]) => files.length)
  .map(([m, files]) => ({ member: m.dir, name: m.name, private: Boolean(m.private), files: files.length, sloc: files.reduce((a, f) => a + f.code, 0) }));
const split = packages.reduce((a, p) => [a[0] + p.files, a[1] + p.sloc], [0, 0]);
if (split[0] !== acc.get(SRC[0]).files || split[1] !== acc.get(SRC[0]).sloc) throw new Error(`census-yard: the per-package split reads ${split[0]} files / ${split[1]} sloc and the row ${SRC[0]} ${acc.get(SRC[0]).files} / ${acc.get(SRC[0]).sloc}`);

writeData('census-yard.json', {
  ...provenance(snap, 'www/atlas.lit-ui-router.dev/generator/census-yard.mjs'),
  orphans,
  rows: rows.map(([instrument, files, sloc]) => ({ instrument, files, sloc })),
  packages,
}, ['orphans', 'rows', 'packages']);
