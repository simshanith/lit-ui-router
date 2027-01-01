// Each stand-in's members, all of them: one dropped from the built declarations fails here.
import type {
  FallbackHrefOptions,
  FallbackStateDeclaration,
  FallbackStateObject,
  FallbackTargetState,
  FallbackTransition,
  FallbackTransitionOptions,
  FallbackTransitionPromise,
  TypedStateService,
} from 'ui-router-registry';

import type { Same } from '../same.js';

export const keys: [
  Same<
    keyof FallbackHrefOptions,
    'relative' | 'lossy' | 'inherit' | 'absolute'
  >,
  Same<
    keyof FallbackStateDeclaration,
    | 'name'
    | 'abstract'
    | 'data'
    | 'parent'
    | 'url'
    | 'params'
    | 'dynamic'
    | 'reloadOnSearch'
  >,
  Same<
    keyof FallbackStateObject,
    | 'name'
    | 'includes'
    | 'path'
    | 'params'
    | 'lazyLoad'
    | 'self'
    | 'parent'
    | 'navigable'
    | 'abstract'
    | 'data'
    | 'toString'
  >,
  Same<
    keyof FallbackTargetState,
    | 'name'
    | 'identifier'
    | 'params'
    | 'options'
    | '$state'
    | 'state'
    | 'exists'
    | 'valid'
    | 'error'
    | 'withState'
    | 'withParams'
    | 'withOptions'
  >,
  Same<
    keyof FallbackTransition,
    | '$id'
    | 'promise'
    | 'success'
    | 'from'
    | 'to'
    | 'params'
    | 'error'
    | 'abort'
    | 'isActive'
    | '$from'
    | '$to'
    | 'targetState'
    | 'redirectedFrom'
    | 'options'
    | 'ignored'
    | 'valid'
  >,
  Same<
    keyof FallbackTransitionOptions,
    | 'location'
    | 'relative'
    | 'inherit'
    | 'notify'
    | 'reload'
    | 'custom'
    | 'supercede'
    | 'source'
  >,
  Same<
    Exclude<keyof FallbackTransitionPromise, keyof Promise<unknown>>,
    'transition'
  >,
  Same<
    keyof TypedStateService,
    | 'transition'
    | 'params'
    | 'current'
    | '$current'
    | 'get'
    | 'defaultErrorHandler'
    | 'go'
    | 'transitionTo'
    | 'target'
    | 'href'
    | 'reload'
    | 'is'
    | 'includes'
  >,
] = [true, true, true, true, true, true, true, true];
