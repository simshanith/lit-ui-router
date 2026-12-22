import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';

import * as v from 'valibot';

import { parseJsonc, readJsonc } from './jsonc.ts';

const dir = mkdtempSync(join(tmpdir(), 'jsonc-'));

after(() => rmSync(dir, { recursive: true, force: true }));

const write = (name: string, text: string): string => {
  const path = join(dir, name);

  writeFileSync(path, text);

  return path;
};

describe('parseJsonc', () => {
  it('reads comments and trailing commas', () => {
    assert.deepEqual(
      parseJsonc('{\n  // note\n  "a": [1, 2,],\n}', 'x.jsonc'),
      {
        a: [1, 2],
      },
    );
  });

  it('names the file, line and column of a parse error', () => {
    assert.throws(
      () => parseJsonc('{\n  "a": }', 'x.jsonc'),
      /^Error: x\.jsonc:2:8: invalid JSONC: ValueExpected$/,
    );
  });
});

describe('readJsonc', () => {
  const Schema = v.object({ name: v.string() });

  it('returns the validated value', () => {
    const path = write('ok.jsonc', '{ "name": "x", /* more */ "extra": 1, }');

    assert.deepEqual(readJsonc(path, Schema), { name: 'x' });
  });

  it('names the file on a schema mismatch', () => {
    const path = write('bad.jsonc', '{ "name": 1 }');

    assert.throws(
      () => readJsonc(path, Schema),
      (error: Error) => error.message.startsWith(`${path}: `),
    );
  });

  it('names the file on a parse error', () => {
    const path = write('broken.jsonc', '{ "name": ');

    assert.throws(
      () => readJsonc(path, Schema),
      (error: Error) => error.message.startsWith(`${path}:1:`),
    );
  });
});
