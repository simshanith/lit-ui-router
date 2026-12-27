/**
 * The custom url matchers plugin: lets a state's url be a matcher that is not the
 * runtime's own `UrlMatcher`, such as one built on `URLPattern`.
 *
 * @module custom-url-matchers
 */

export { customUrlMatchersPlugin } from './custom-url-matchers-plugin.ts';

export type {
  CustomUrlMatcherFactory,
  CustomUrlMatcherParam,
  CustomUrlMatchersPlugin,
  CustomUrlMatchersUrlService,
  CustomUrlMatcher,
  ParamFactory,
} from './custom-url-matchers-plugin.ts';
