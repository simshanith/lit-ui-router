import type { StateDeclaration } from '@uirouter/core';

import { urlPattern } from '../src/url-pattern.ts';
import type {
  UrlPatternComponents,
  UrlPatternOptions,
  UrlPatternUrl,
} from '../src/url-pattern.ts';

// Pure type-level: the `.types.ts` name keeps it out of the node --test glob; the compile is the assertion.

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

type Phantom<U> = U extends { readonly '~urlPattern': infer P } ? P : never;

// A string pathname keeps its literal, and no options declare no query names.
const user = urlPattern('/users/:id');

export const stringForm: [
  Equal<typeof user, UrlPatternUrl<'/users/:id', readonly []>>,
  Equal<
    Phantom<typeof user>,
    { readonly pathname: '/users/:id'; readonly query: readonly [] }
  >,
] = [true, true];

// The components form keeps its pathname too, and query names keep their literals and order.
const code = urlPattern(
  { pathname: '/codes/:code(\\d+)', search: '*' },
  { query: ['sort', 'page'] },
);

export const componentsForm: Equal<
  typeof code,
  UrlPatternUrl<'/codes/:code(\\d+)', readonly ['sort', 'page']>
> = true;

// Widened inputs widen the type, and a bare annotation accepts every literal.
declare const pathname: string;

declare const components: UrlPatternComponents;

declare const options: UrlPatternOptions;

const wideString = urlPattern(pathname);

const wideComponents = urlPattern(components, options);

export const widened: [
  Equal<typeof wideString, UrlPatternUrl<string, readonly []>>,
  Equal<typeof wideComponents, UrlPatternUrl>,
] = [true, true];

export const bare: UrlPatternUrl = code;

export const bareFromWide: UrlPatternUrl = wideComponents;

// The brand still fits core's string-typed url, but a plain string isn't one.
export const state: StateDeclaration = { name: 'user', url: user };

// @ts-expect-error a string isn't a urlPattern() url
export const notPattern: UrlPatternUrl = '/users/:id';

// @ts-expect-error the phantom pathname is checked
export const wrongPathname: UrlPatternUrl<'/teams/:id'> = user;
