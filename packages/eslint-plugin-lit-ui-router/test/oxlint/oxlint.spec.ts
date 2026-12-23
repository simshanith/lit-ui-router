// The oxlint `jsPlugins` lane (#676): the same rule, loaded by bare specifier
// into oxlint at the exact catalog pin. `jsPlugins` is alpha and outside
// semver, so this gates the pinned version only — a bump PR is where a break
// surfaces, the same way the eslint-plugin-oxlint exact pin works.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';

const here = dirname(fileURLToPath(import.meta.url));
const require_ = createRequire(import.meta.url);
const oxlintBin = join(
  dirname(require_.resolve('oxlint/package.json')),
  'bin',
  'oxlint',
);

interface Diagnostic {
  message: string;
  code: string;
  severity: string;
  filename: string;
}

const run = (
  fixture = 'anchors.js',
  config = '.oxlintrc.json',
): Diagnostic[] => {
  let stdout: string;
  try {
    stdout = execFileSync(
      process.execPath,
      [oxlintBin, '--config', config, '-f', 'json', fixture],
      { cwd: here, encoding: 'utf8' },
    );
  } catch (error) {
    // oxlint exits non-zero when it reports; the JSON still rides stdout.
    stdout = (error as { stdout?: string }).stdout ?? '';
  }
  const parsed = JSON.parse(stdout) as { diagnostics: Diagnostic[] };
  return parsed.diagnostics;
};

void describe('oxlint jsPlugins', () => {
  const diagnostics = run();

  void it('reports exactly the two dead anchors, under our rule id', () => {
    assert.deepEqual(
      diagnostics.map((diagnostic) => diagnostic.code),
      ['lit-ui-router(anchor-is-valid)', 'lit-ui-router(anchor-is-valid)'],
    );
  });

  void it('reports both as noHref, not preferButton or invalidHref', () => {
    for (const diagnostic of diagnostics) {
      assert.match(diagnostic.message, /^The href attribute is required/);
      assert.equal(diagnostic.severity, 'error');
    }
  });

  void it('leaves the uiSref and srefHref anchors alone', () => {
    // Lines 5 and 13 are the navigable anchors; only lines 6 and 7 may report.
    const lines = diagnostics.map(
      (diagnostic) =>
        (diagnostic as unknown as { labels: { span: { line: number } }[] })
          .labels[0]?.span.line,
    );
    assert.deepEqual(lines, [6, 7]);
  });
});

void describe('oxlint jsPlugins: allowElementParts through an override', () => {
  const diagnostics = run('prerendered/served.js');

  void it('reports both element parts, and leaves the served form alone', () => {
    assert.deepEqual(
      diagnostics.map((diagnostic) => [
        diagnostic.code,
        (diagnostic as unknown as { labels: { span: { line: number } }[] })
          .labels[0]?.span.line,
      ]),
      [
        ['lit-ui-router(anchor-is-valid)', 12],
        ['lit-ui-router(sref-active-class-aria-current)', 13],
      ],
    );
  });
});

// oxlint overrides take no `settings`, so the setting is top-level only.
void describe('oxlint jsPlugins: settings.allowElementParts', () => {
  const lines = (diagnostics: Diagnostic[]) =>
    diagnostics.map((diagnostic) => [
      diagnostic.code,
      (diagnostic as unknown as { labels: { span: { line: number } }[] })
        .labels[0]?.span.line,
    ]);

  void it('reaches both rules from the top-level settings', () => {
    assert.deepEqual(
      lines(run('prerendered/served.js', 'settings.oxlintrc.json')),
      [
        ['lit-ui-router(anchor-is-valid)', 12],
        ['lit-ui-router(sref-active-class-aria-current)', 13],
      ],
    );
  });

  void it('yields to the rule option an override sets', () => {
    assert.deepEqual(lines(run('anchors.js', 'settings.oxlintrc.json')), [
      ['lit-ui-router(anchor-is-valid)', 6],
      ['lit-ui-router(anchor-is-valid)', 7],
    ]);
  });
});

void describe('oxlint jsPlugins: the option-aware rules', () => {
  const diagnostics = run('directives.js');

  void it('reports one of each, under our rule ids', () => {
    assert.deepEqual(
      diagnostics.map((diagnostic) => diagnostic.code),
      [
        'lit-ui-router(sref-assign-href)',
        'lit-ui-router(sref-active-aria-current)',
        'lit-ui-router(directive-position)',
        'lit-ui-router(directive-position)',
        'lit-ui-router(directive-position)',
        'lit-ui-router(sref-active-class-aria-current)',
        'lit-ui-router(sref-status-aria-current)',
      ],
    );
  });

  void it('names the directive and the position it needs', () => {
    assert.match(
      diagnostics[3]?.message ?? '',
      /^`srefHref` must be used as an attribute part/,
    );
    assert.match(
      diagnostics[4]?.message ?? '',
      /^`srefActiveClass` must be bound in the `class` attribute/,
    );
    assert.match(
      diagnostics[5]?.message ?? '',
      /^srefActiveClass marks this <a> active for CSS only; bind aria-current=\$\{srefAriaCurrent\(\{ state: 'home' \}\)\}/,
    );
    assert.match(
      diagnostics[6]?.message ?? '',
      /^The classes on this <a> read this\.users's status/,
    );
  });

  void it('leaves the documented fixes alone', () => {
    // Lines 13, 17, 20, 40, 42, 63 and 80 are the offenders; the fixes follow.
    const lines = diagnostics.map(
      (diagnostic) =>
        (diagnostic as unknown as { labels: { span: { line: number } }[] })
          .labels[0]?.span.line,
    );
    assert.deepEqual(lines, [13, 17, 20, 40, 42, 63, 80]);
  });
});

void describe('oxlint jsPlugins: the silent-failure rules', () => {
  const diagnostics = run('silent-failures.js');

  void it('reports all four silent-failure rules under our rule ids', () => {
    assert.deepEqual(
      diagnostics.map((diagnostic) => diagnostic.code),
      [
        'lit-ui-router(no-ui-router-router-property)',
        'lit-ui-router(no-sref-href-with-ui-sref)',
        'lit-ui-router(no-internal-anchor-href)',
        'lit-ui-router(no-this-transition)',
      ],
    );
  });

  void it('leaves the corrected and exempt forms alone', () => {
    const lines = diagnostics.map(
      (diagnostic) =>
        (diagnostic as unknown as { labels: { span: { line: number } }[] })
          .labels[0]?.span.line,
    );
    assert.deepEqual(lines, [7, 11, 17, 31]);
  });
});
