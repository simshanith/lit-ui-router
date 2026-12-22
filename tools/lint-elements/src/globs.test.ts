import assert from 'node:assert/strict';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { WORKSPACE_SRC_GLOB } from '@tools/shared/globs.ts';
import { readJsonc } from '@tools/shared/jsonc.ts';
import * as v from 'valibot';

const { overrides } = readJsonc(
  join(import.meta.dirname, '..', 'elements.oxlintrc.json'),
  v.object({
    overrides: v.array(
      v.object({
        files: v.array(v.string()),
        rules: v.optional(v.record(v.string(), v.unknown())),
      }),
    ),
  }),
);

function expandBraces(glob: string): string[] {
  const match = /\{([^}]+)\}/.exec(glob);

  if (match === null) return [glob];

  return match[1]
    .split(',')
    .flatMap((part) => expandBraces(glob.replace(match[0], part)));
}

describe('WORKSPACE_SRC_GLOB', () => {
  it('matches the files of the custom-element override', () => {
    const elements = overrides.filter(
      (o) => o.rules?.['lit/no-invalid-html'] === 'error',
    );

    assert.equal(elements.length, 1);
    assert.deepEqual(elements[0].files, expandBraces(WORKSPACE_SRC_GLOB));
  });
});
