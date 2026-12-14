// Rule-authoring hygiene (#659): eslint-plugin-eslint-plugin over the plugin's
// own source, package-local so the root config stays on manifests.
// Deliberately NOT named eslint.config.*: eslint 10 resolves config per file
// from the nearest eslint.config.*, and a discoverable one here would shadow
// the root config for this whole directory — the package-json lane would
// silently skip the package. lint:rules passes it via --config.
import tsParser from '@tools/eslint-ts-parser';
import eslintPluginPlugin from 'eslint-plugin-eslint-plugin';

export default [
  { ignores: ['dist/**'] },
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  {
    ...eslintPluginPlugin.configs.recommended,
    files: ['src/**/*.ts'],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    },
  },
  {
    files: ['src/**/*.ts'],
    // Mirrors .oxlintrc.json so its `complexity` disable comments count as used here.
    rules: { complexity: ['error', { max: 15 }] },
  },
];
