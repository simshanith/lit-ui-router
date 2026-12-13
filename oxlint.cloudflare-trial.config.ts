// Report-only trial of @cloudflare/oxlint-config (`pnpm lint:cloudflare-trial`):
// the preset at warn under the resolved .oxlintrc.json, so every warning is a
// finding the gate doesn't already report. No turbo lint task reads this file.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import cloudflare from '@cloudflare/oxlint-config';
import { defineConfig } from 'oxlint';
import type {
  DummyRule,
  DummyRuleMap,
  OxlintConfig,
  OxlintOverride,
} from 'oxlint';

const toWarn = (rule: DummyRule | undefined): DummyRule => {
  if (rule === undefined || rule === 'off' || rule === 0) return 'off';

  return Array.isArray(rule) ? ['warn', ...rule.slice(1)] : 'warn';
};

const warnAll = (rules: DummyRuleMap = {}): DummyRuleMap =>
  Object.fromEntries(
    Object.entries(rules).map(([name, rule]) => [name, toWarn(rule)]),
  );

const preset: OxlintConfig = {
  ...cloudflare,
  rules: warnAll(cloudflare.rules),
  overrides: (cloudflare.overrides ?? []).map((override): OxlintOverride => ({
    ...override,
    rules: warnAll(override.rules),
  })),
};

// SAFETY: --print-config emits the resolved .oxlintrc.json as plain JSON.
const gate = JSON.parse(
  execFileSync(
    join(import.meta.dirname, 'node_modules/.bin/oxlint'),
    ['-c', '.oxlintrc.json', '--print-config'],
    { cwd: import.meta.dirname, encoding: 'utf8' },
  ),
) as OxlintConfig & { $schema?: string };

delete gate.$schema;

export default defineConfig({
  extends: [preset, gate],
  plugins: [
    ...new Set([...(cloudflare.plugins ?? []), ...(gate.plugins ?? [])]),
  ],
  env: { ...cloudflare.env, ...gate.env },
  settings: gate.settings,
  options: {
    typeAware: true,
    typeCheck: false,
    reportUnusedDisableDirectives: 'off',
  },
  // eslint-plugin-lit-ui-router's own lint:oxlint skips its fixtures
  ignorePatterns: [
    ...(gate.ignorePatterns ?? []),
    'packages/eslint-plugin-lit-ui-router/test/oxlint/**',
  ],
});
