import type {
  ParamDeclaration as CoreParamDeclaration,
  ParamTypeDefinition,
  RawParams,
  UrlConfig,
  UrlMatcherCompileConfig,
} from '@uirouter/core';

import type {
  exec,
  ParamDeclaration,
  ParamType,
  UrlCompileConfig,
  UrlMatcherCompilerConfig,
} from '../url-matcher.ts';

// Compile-time only: the core-free types restate core's members, so each
// direction a consumer relies on stays assignable.

type Assignable<From, To> = [From] extends [To] ? true : false;

// A url config passes straight to a core router's matcher config, and back.
export const configToCore: Assignable<
  UrlCompileConfig,
  Pick<UrlMatcherCompileConfig, 'strict' | 'caseInsensitive'>
> = true;

export const configFromCore: Assignable<
  Pick<UrlMatcherCompileConfig, 'strict' | 'caseInsensitive'>,
  UrlCompileConfig
> = true;

export const squashPolicy: Assignable<
  NonNullable<UrlCompileConfig['defaultSquashPolicy']>,
  NonNullable<Parameters<UrlConfig['defaultSquashPolicy']>[0]>
> = true;

export const decodeParams: Assignable<
  NonNullable<UrlMatcherCompilerConfig['decodeParams']>,
  NonNullable<UrlMatcherCompileConfig['decodeParams']>
> = true;

// A core param type definition, given a name and a pattern, is a matcher ParamType.
export const paramTypeFromCore: Assignable<
  Required<Pick<ParamTypeDefinition, 'pattern'>> &
    Pick<ParamTypeDefinition, 'is' | 'decode' | 'encode' | 'equals' | 'raw'> & {
      name: string;
    },
  ParamType
> = true;

// Core's declaration members the matcher honors keep their types.
export const declarationToCore: Assignable<
  Pick<CoreParamDeclaration, 'value' | 'squash' | 'dynamic' | 'inherit'>,
  Omit<ParamDeclaration, 'type'>
> = true;

export const declarationFromCore: Assignable<
  Omit<ParamDeclaration, 'type'>,
  Pick<CoreParamDeclaration, 'value' | 'squash' | 'dynamic' | 'inherit'>
> = true;

// exec() returns core's RawParams shape.
export const execToCore: Assignable<
  NonNullable<ReturnType<typeof exec>>,
  RawParams
> = true;

export const execFromCore: Assignable<
  RawParams,
  NonNullable<ReturnType<typeof exec>>
> = true;
