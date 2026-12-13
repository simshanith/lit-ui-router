/**
 * Standalone URL path matching: compiles ui-router URL patterns and matches
 * pathnames with ui-router's exact semantics, with no router instance.
 *
 * @module url-matcher
 */

export {
  compare,
  compareParts,
  compileParam,
  decodeCaptures,
  exec,
  format,
  formatParts,
  getReplace,
  getSquashPolicy,
  paramValidates,
  paramValue,
  resolveCompilerConfig,
  urlMatcherFactory,
} from '@repo/router-url/url-matcher';

export type {
  CompiledMatcher,
  CompiledParam,
  FormattedParts,
  MatcherParts,
  ParamDeclaration,
  ParamType,
  ParamTypes,
  RawParams,
  Replace,
  ResolvedConfig,
  UrlCompileConfig,
  UrlMatcherCompileOptions,
  UrlMatcherCompilerConfig,
} from '@repo/router-url/url-matcher';
