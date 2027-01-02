// Media-type negotiation over an `Accept` header; `accept.test.ts` holds its choices to `negotiator`'s.

/** A media type or range with its parameters, `q` apart. */
interface MediaType {
  type: string;
  subtype: string;
  params: ReadonlyMap<string, string>;
  q: number;
}

const SEMICOLON = ';';

const COMMA = ',';

const isBlank = (char: string | undefined): boolean =>
  char === ' ' || char === '\t';

const trimEnd = (text: string): string => {
  let end = text.length;

  while (isBlank(text[end - 1])) end -= 1;

  return text.slice(0, end);
};

const skipBlank = (text: string, from: number): number => {
  let at = from;

  while (isBlank(text[at])) at += 1;

  return at;
};

/** The index of the next `;`, of the next `,` when `listed`, or of the end. */
const valueEnd = (text: string, from: number, listed: boolean): number => {
  let at = from;

  while (
    at < text.length &&
    text[at] !== SEMICOLON &&
    !(listed && text[at] === COMMA)
  )
    at += 1;

  return at;
};

/** A parameter as it was read: `name` and `value` are absent for one that names none, and `end` is where it stopped. */
interface Parameter {
  name?: string;
  value?: string;
  end: number;
}

/** A quoted parameter value from just past its opening quote, and where it closed; unclosed, it has no value. */
const quoted = (text: string, from: number): Parameter => {
  let value = '';
  let at = from;

  while (at < text.length) {
    const char = text[at];
    at += 1;

    if (char === '"') return { value, end: at };

    if (char === '\\' && at < text.length) {
      value += text[at];
      at += 1;
    } else value += char;
  }

  return { end: at };
};

/** One parameter from `from`, its name's start, to the `;` or `,` that ends it; a name with no `=` is no parameter. */
const parameter = (text: string, from: number, listed: boolean): Parameter => {
  const end = valueEnd(text, from, listed);
  // Looked for within the parameter alone, so a long header is read once.
  const equals = text.slice(from, end).indexOf('=');

  if (equals === -1) return { end };

  const name = trimEnd(text.slice(from, from + equals)).toLowerCase();
  const start = skipBlank(text, from + equals + 1);

  if (text[start] !== '"') {
    const stop = valueEnd(text, start, listed);

    return { name, value: trimEnd(text.slice(start, stop)), end: stop };
  }

  const { value, end: closed } = quoted(text, start + 1);

  return { name, value, end: valueEnd(text, closed, listed) };
};

/** One member of a header as it was read: its text before any parameter, its parameters, and where it stopped. */
interface Member {
  range: string;
  params: Map<string, string>;
  end: number;
}

/** One media type from `from`, the first of each parameter name kept; `listed` ends it at a `,`. */
const member = (text: string, from: number, listed: boolean): Member => {
  const start = skipBlank(text, from);
  let at = valueEnd(text, start, listed);
  const range = trimEnd(text.slice(start, at));
  const params = new Map<string, string>();

  while (at < text.length && text[at] === SEMICOLON) {
    const { name, value, end } = parameter(
      text,
      skipBlank(text, at + 1),
      listed,
    );

    if (name !== undefined && value !== undefined && !params.has(name))
      params.set(name, value);
    at = end;
  }

  return { range, params, end: at };
};

/** The media type a member spells, or null for one without a `/`; an absent or empty `q` is 1. */
const mediaType = ({ range, params }: Member): MediaType | null => {
  const slash = range.indexOf('/');

  if (slash === -1) return null;

  const q = params.get('q');
  params.delete('q');

  return {
    type: range.slice(0, slash).toLowerCase(),
    subtype: range.slice(slash + 1).toLowerCase(),
    params,
    q: q ? Number.parseFloat(q) : 1,
  };
};

/** A range with its place in the header. */
interface Ranked {
  range: MediaType;
  order: number;
}

const rangesOf = (accept: string): Ranked[] => {
  const ranges: Ranked[] = [];
  let at = 0;
  let order = 0;

  while (at < accept.length) {
    const parsed = member(accept, at, true);
    const range = mediaType(parsed);

    if (range) ranges.push({ range, order });
    at = parsed.end + 1;
    order += 1;
  }

  return ranges;
};

/** How well a range matches a type, or null when it doesn't: 4 for the type, 2 for the subtype, 1 for parameters. */
const specificity = (range: MediaType, offered: MediaType): number | null => {
  const type = range.type === offered.type;
  const subtype = range.subtype === offered.subtype;

  if (!type && range.type !== '*') return null;

  if (!subtype && range.subtype !== '*') return null;

  const named = [...range.params].every(
    ([name, value]) =>
      value === '*' ||
      value.toLowerCase() === (offered.params.get(name) ?? '').toLowerCase(),
  );

  if (!named) return null;

  return (type ? 4 : 0) + (subtype ? 2 : 0) + (range.params.size > 0 ? 1 : 0);
};

/** The range that governs an offered type, and that type's place among those offered. */
interface Priority {
  q: number;
  specificity: number;
  order: number;
  index: number;
}

/** The priority of `offered` under the header's ranges: the most specific range governs, then the higher `q`, then the later range. */
const priorityOf = (
  offered: MediaType,
  ranges: readonly Ranked[],
  index: number,
): Priority => {
  let best: Priority = { q: 0, specificity: 0, order: -1, index };

  for (const { range, order } of ranges) {
    const matched = specificity(range, offered);

    if (
      matched !== null &&
      (best.specificity - matched || best.q - range.q || best.order - order) < 0
    )
      best = { q: range.q, specificity: matched, order, index };
  }

  return best;
};

/**
 * The `offered` media types an `Accept` header takes, most preferred first: by `q`, then by the
 * specificity of the range that matched, then by that range's place in the header, then by
 * `offered`'s own order. A type whose range has `q=0`, or that no range matches, is left out.
 * A null header, for a request without one, accepts anything.
 */
export const preferredTypes = <Type extends string>(
  accept: string | null,
  offered: readonly Type[],
): Type[] => {
  const ranges = rangesOf(accept ?? '*/*');

  return offered
    .flatMap((type, index) => {
      const parsed = mediaType(member(type, 0, false));

      return parsed
        ? [{ type, priority: priorityOf(parsed, ranges, index) }]
        : [];
    })
    .filter(({ priority }) => priority.q > 0)
    .sort(
      ({ priority: a }, { priority: b }) =>
        b.q - a.q ||
        b.specificity - a.specificity ||
        a.order - b.order ||
        a.index - b.index,
    )
    .map(({ type }) => type);
};

/** The `offered` media type an `Accept` header prefers, or undefined when it takes none of them. */
export const preferredType = <Type extends string>(
  accept: string | null,
  offered: readonly Type[],
): Type | undefined => preferredTypes(accept, offered)[0];

/** Whether an `Accept` header has a range naming `type` itself, as against a wildcard over it; its `q` is for `preferredType` to weigh. */
export const namesType = (accept: string | null, type: string): boolean => {
  const named = mediaType(member(type, 0, false));

  return rangesOf(accept ?? '').some(
    ({ range }) =>
      range.type === named?.type && range.subtype === named.subtype,
  );
};
