/**
 * The custom matchers plugin: lets a state's url be a matcher that is not the
 * runtime's own `UrlMatcher`, such as one built on `URLPattern`.
 *
 * @module custom-matchers
 */

export { customMatchersPlugin } from './custom-matchers-plugin.ts';

export type {
  CustomMatcherFactory,
  CustomMatcherParam,
  CustomMatchersPlugin,
  CustomMatchersUrlService,
  CustomUrlMatcher,
  ParamFactory,
} from './custom-matchers-plugin.ts';
