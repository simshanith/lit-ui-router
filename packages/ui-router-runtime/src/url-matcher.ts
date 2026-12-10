/**
 * Standalone URL path matching: compiles ui-router URL patterns and matches
 * pathnames with ui-router's exact semantics, with no router instance: the
 * public subset of what `ui-router-server/url-matcher` exports, the same
 * matcher without the server's `@internal` helpers.
 *
 * @module url-matcher
 */

export {
  compare,
  exec,
  format,
  urlMatcherFactory,
} from '@repo/router-url/url-matcher';

export type {
  CompiledMatcher,
  CompiledParam,
  ParamDeclaration,
  ParamType,
  ParamTypes,
  RawParams,
  Replace,
  UrlCompileConfig,
  UrlMatcherCompileOptions,
  UrlMatcherCompilerConfig,
} from '@repo/router-url/url-matcher';
