import type {
  BuilderFunction,
  Param,
  ParamType,
  RawParams,
  StateDeclaration,
  StateObject,
  UIRouter,
  UrlMatcher,
} from '@uirouter/core';

/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns, typescript/no-unsafe-assignment, typescript/no-base-to-string -- param values are core's untyped (`any`) values */

// A matcher of another kind, as ui-router-server's urlPatternPlugin builds
// one: no subclass of either router's UrlMatcher, only the members both call.
// It matches `<prefix>/<one segment>` and reads its query params by name.

/** What a state's `url` holds for a {@link SegmentMatcher}: an object, not a string. */
export interface SegmentUrl {
  readonly prefix: string;
  readonly id: string;
  readonly query?: readonly string[];
}

const declarations = new WeakSet();

/** Declares a segment url; typed a string, as core types a state's `url`. */
export const segmentUrl = (
  prefix: string,
  id: string,
  query?: readonly string[],
): string => {
  const declaration: SegmentUrl = Object.freeze({ prefix, id, query });
  declarations.add(declaration);

  // SAFETY: the value is the declaration object; the decorator below reads it back.
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions -- the one cast that keeps declaration sites cast-free
  return declaration as unknown as string;
};

const declarationOf = (url: unknown): SegmentUrl | undefined =>
  url instanceof Object && declarations.has(url)
    ? // SAFETY: only segmentUrl adds to the set.
      // oxlint-disable-next-line anti-slop/require-safety-comment-for-type-assertion -- stated on the line above
      (url as SegmentUrl)
    : undefined;

/** A url matcher that is no `UrlMatcher`: both routers take it by its functions. */
export class SegmentMatcher {
  readonly pattern: string;
  /** Core's matcher cache: `weights` is what its rule sort reads. */
  readonly _cache: { readonly weights: readonly number[] };
  readonly #prefix: string;
  readonly #path: Param;
  readonly #own: readonly Param[];
  readonly #parent: SegmentMatcher | null;

  constructor(
    { prefix, id }: SegmentUrl,
    own: readonly Param[],
    parent: SegmentMatcher | null,
  ) {
    this.#prefix = `${parent ? parent.pattern : ''}${prefix}`;
    this.pattern = `${this.#prefix}/<${id}>`;
    this.#path = own[0];
    this.#own = own;
    this.#parent = parent;

    // '/' 1, static text 2, a param 3.
    this._cache = {
      weights: [...(parent?._cache.weights ?? []), 1, 2, 1, 3],
    };
  }

  append(url: UrlMatcher): UrlMatcher {
    throw new Error(`'${String(url)}' can't extend '${this.pattern}'`);
  }

  isRoot(): boolean {
    return false;
  }

  toString(): string {
    return this.pattern;
  }

  _getDecodedParamValue(value: unknown, param: Param): unknown {
    return param.value(value);
  }

  exec(path: string, search: RawParams = {}, hash?: string): RawParams | null {
    const inherited = this.#parent
      ? this.#parent.exec(path.slice(0, path.lastIndexOf(this.#suffix())))
      : {};

    const rest = this.#parent
      ? path.slice(path.lastIndexOf(this.#suffix()))
      : path;

    const match = /^\/([^/]+)\/([^/]+)$/.exec(rest);

    if (!inherited || match?.[1] !== this.#suffix().slice(1)) return null;

    const values: RawParams = {
      ...inherited,
      [this.#path.id]: this.#path.value(decodeURIComponent(match[2])),
    };

    for (const param of this.#own.slice(1))
      values[param.id] = param.value(search[param.id]);

    if (hash) values['#'] = hash;

    return values;
  }

  parameters(opts: { inherit?: boolean } = {}): Param[] {
    return opts.inherit === false || !this.#parent
      ? [...this.#own]
      : [...this.#parent.parameters(), ...this.#own];
  }

  parameter(id: string, opts: { inherit?: boolean } = {}): Param | null {
    return this.parameters(opts).find((param) => param.id === id) ?? null;
  }

  // Core's url rule validates what exec returned, null included.
  validates(params?: RawParams | null): boolean {
    const values = params ?? {};

    return this.parameters().every(
      (param) =>
        !Object.hasOwn(values, param.id) || param.validates(values[param.id]),
    );
  }

  format(values: RawParams = {}): string | null {
    if (!this.validates(values)) return null;

    const value: unknown = this.#path.value(values[this.#path.id]);

    if (value == null || value === '') return null;

    const base = this.#parent ? this.#parent.format(values) : '';

    if (base === null) return null;

    const query = this.#own
      .slice(1)
      .filter((param) => values[param.id] != null)
      .map(
        (param) =>
          `${param.id}=${encodeURIComponent(String(values[param.id]))}`,
      );

    return `${base}${this.#suffix()}/${encodeURIComponent(String(value))}${query.length ? `?${query.join('&')}` : ''}`;
  }

  #suffix(): string {
    return this.#prefix.slice(this.#parent?.pattern.length ?? 0);
  }
}

// Core's ParamFactory with the null url type its own builder passes.
interface NullableTypeParamFactory {
  fromPath(id: string, type: ParamType | null, state: StateDeclaration): Param;
  fromSearch(
    id: string,
    type: ParamType | null,
    state: StateDeclaration,
  ): Param;
}

/** A `'url'` builder: a {@link segmentUrl} becomes a {@link SegmentMatcher}, any other url goes to the router's own builder. */
export const segmentUrlBuilder =
  (router: UIRouter): BuilderFunction =>
  (state: StateObject, parent?: BuilderFunction) => {
    const declaration = declarationOf(state.self.url);

    if (!declaration)
      // SAFETY: the router's own builder returns its matcher, typed any.
      return parent?.(state) as UrlMatcher | null;

    const factory: NullableTypeParamFactory =
      // oxlint-disable-next-line typescript/no-deprecated -- the only handle either router gives on its param factory
      router.urlMatcherFactory.paramFactory;

    const base: unknown = (
      state.parent?.navigable ?? router.stateRegistry.root()
    ).url;

    return new SegmentMatcher(
      declaration,
      [
        factory.fromPath(declaration.id, null, state.self),
        ...(declaration.query ?? []).map((name) =>
          factory.fromSearch(name, null, state.self),
        ),
      ],
      base instanceof SegmentMatcher ? base : null,
    );
  };
