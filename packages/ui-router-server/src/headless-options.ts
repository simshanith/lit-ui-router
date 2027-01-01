import type { UrlPatternCompiler } from './redirects.ts';

/** Options for `createHeadlessRouter`, on either router, beside the url config. */
export interface HeadlessRouterOptions {
  /**
   * The compiler for {@link url-pattern!urlPattern | urlPattern} urls:
   * {@link url-pattern/server!urlPatternCompiler | `urlPatternCompiler`}.
   */
  urlPattern?: Pick<UrlPatternCompiler, 'plugin'>;
}

/** Throws for a `urlPattern` with no plugin: a JS caller can hand over urlPatternMatcherCompiler, whose type has none. */
export const assertHeadlessOptions = ({
  urlPattern,
}: HeadlessRouterOptions): void => {
  if (urlPattern && !('plugin' in urlPattern))
    throw new Error(
      'createHeadlessRouter: urlPattern needs urlPatternCompiler; urlPatternMatcherCompiler carries no client plugin',
    );
};
