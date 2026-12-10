/**
 * Standalone URL path matching: compiles ui-router URL patterns and matches
 * pathnames with ui-router's exact semantics, with no router instance. The
 * same matcher `ui-router-server/url-matcher` exports.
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
  Replace,
  UrlCompileConfig,
  UrlMatcherCompileOptions,
  UrlMatcherCompilerConfig,
} from '@repo/router-url/url-matcher';
