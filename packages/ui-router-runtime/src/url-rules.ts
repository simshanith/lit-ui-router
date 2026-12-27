/**
 * The url rules plugin: state rules, static `when()` and `otherwise()`, url
 * matching and `sync()`.
 *
 * @module url-rules
 */

export { urlRulesPlugin } from './rules.ts';

export type {
  UrlRuleFactory,
  UrlRules,
  UrlRulesPlugin,
  UrlServiceWithRules,
} from './rules.ts';
