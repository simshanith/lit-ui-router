import type {
  Param as CoreParam,
  UrlMatcherFactory as CoreUrlMatcherFactory,
} from '@uirouter/core';

import type {
  Param,
  ParamFactory,
  UrlMatcher,
  UrlMatcherFactory,
  UrlService,
} from '../src/compat.ts';

// Pure type-level: the members a matcher of another kind is built from and read through, under core's names (#2844).

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

declare const factory: UrlMatcherFactory;

declare const matcher: UrlMatcher;

declare const urlService: UrlService;

export const recognized: boolean = factory.isMatcher(matcher);

export const appended: UrlMatcher = matcher.append(matcher);

export const own: Param[] = matcher.parameters({ inherit: false });

export const path: Param = factory.paramFactory.fromPath('id', null, {});

export const decodes: boolean = urlService.config._decodeParams;

// Core's factory builds config params too; compat's builds a url's.
export const factoryMembers: Equal<
  keyof ParamFactory,
  Exclude<keyof CoreUrlMatcherFactory['paramFactory'], 'fromConfig'>
> = true;

export const raw: Equal<Param['raw'], CoreParam['raw']> = true;

export const replaced: Equal<
  keyof Param['replace'][number],
  keyof CoreParam['replace'][number]
> = true;
