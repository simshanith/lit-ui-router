// JSONC (comments, trailing commas) as wrangler, turbo and oxlint configs use
// it. jsonc-parser is VS Code's implementation; node:fs only, so not for the
// Workers Builds build command, which runs before install.
import { readFileSync } from 'node:fs';

import type { Json } from '@tools/bootstrap/types.ts';
import { type ParseError, parse, printParseErrorCode } from 'jsonc-parser';
import * as v from 'valibot';

/** `line:column`, both 1-based, of an offset into `text`. */
function locate(text: string, offset: number): string {
  const before = text.slice(0, offset);
  const line = before.split('\n').length;

  return `${line}:${offset - before.lastIndexOf('\n')}`;
}

/** Parse JSONC; throws `<file>:<line>:<column>: <error>` on the first parse error. */
export function parseJsonc(text: string, file = '<jsonc>'): Json {
  const errors: ParseError[] = [];
  // SAFETY: jsonc-parser's parse builds only JSON values
  const result = parse(text, errors, { allowTrailingComma: true }) as Json;
  const [first] = errors;

  if (first) {
    throw new Error(
      `${file}:${locate(text, first.offset)}: invalid JSONC: ${printParseErrorCode(first.error)}`,
    );
  }

  return result;
}

/** Read and parse a JSONC file, then validate it; throws with the path on either failure. */
export function readJsonc<Schema extends v.GenericSchema>(
  path: string,
  schema: Schema,
): v.InferOutput<Schema> {
  const result = v.safeParse(
    schema,
    parseJsonc(readFileSync(path, 'utf8'), path),
  );

  if (!result.success) {
    throw new Error(`${path}: ${v.summarize(result.issues)}`);
  }

  return result.output;
}
