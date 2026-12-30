import type {
  Param as CoreParam,
  UrlMatcherFactory as CoreUrlMatcherFactory,
} from '@uirouter/core';

import type {
  Param,
  ParamFactory,
  UrlMatcher,
  UrlMatcherFactory,
  UrlRuleFactory,
  UrlService,
} from '../src/compat.ts';

// Pure type-level: the members a matcher of another kind is built from and read through, under core's names (#2844).

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

declare const factory: UrlMatcherFactory;

declare const matcher: UrlMatcher;

declare const ruleFactory: UrlRuleFactory;

declare const urlService: UrlService;

export const recognized: boolean = factory.isMatcher(matcher);

// As core's: a plain test, so a value typed `any`, which a 'url' builder's parent returns, stays `any`.
// oxlint-disable-next-line typescript/no-explicit-any -- the type under test
declare const builtUrl: any;

if (factory.isMatcher(builtUrl))
  // oxlint-disable-next-line typescript/no-unsafe-member-access, typescript/no-unsafe-call -- reads through `any`, as a 'url' builder does
  void builtUrl.isRoot(builtUrl.pattern);

export const appended: UrlMatcher = matcher.append(matcher);

export const own: Param[] = matcher.parameters({ inherit: false });

export const path: Param = factory.paramFactory.fromPath('id', null, {});

export const decodes: boolean = urlService.config._decodeParams;

export const config: Param = factory.paramFactory.fromConfig('id', null, {});

export const found: Param | null = matcher.parameter('id', { inherit: false });

export const compiled: UrlMatcher = ruleFactory.compile('/:id');

export const factoryMembers: Equal<
  keyof ParamFactory,
  keyof CoreUrlMatcherFactory['paramFactory']
> = true;

export const raw: Equal<Param['raw'], CoreParam['raw']> = true;

export const replaced: Equal<
  keyof Param['replace'][number],
  keyof CoreParam['replace'][number]
> = true;
