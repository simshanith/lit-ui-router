import { UIRouter } from 'ui-router-runtime';
import type { Param } from 'ui-router-runtime';

declare const param: Param;

// Left to inference, so declaration emit has to name each type from the root entry.
export const paramType = param.type;

export const paramLocation = param.location;

export const typeOf = (each: Param) => each.type;

const router = new UIRouter();

export const stateTypes = router.stateRegistry
  .get()
  .map((state) => Object.values(state.$$state!().params).map(typeOf));

export const isActive = (...args: Parameters<typeof router.stateService.is>) =>
  router.stateService.is(...args);

export const goTo = router.stateService.go;

export const findState = router.stateRegistry.matcher.find;

export const target = router.stateService.target;

export const matcher = router.stateRegistry.matcher;

export const onStart = router.transitionService.onStart;

export const onEnter = router.transitionService.onEnter;
