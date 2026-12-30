import type { Transition, UIRouter } from 'ui-router-runtime';

// Without ./compat, an event's name is one of the router's own nine.

declare const router: UIRouter;

declare const transition: Transition;

const LABELS = {
  onCreate: 'create',
  onBefore: 'before',
  onStart: 'start',
  onExit: 'exit',
  onRetain: 'retain',
  onEnter: 'enter',
  onFinish: 'finish',
  onSuccess: 'success',
  onError: 'error',
};

export const labels: string[] = router.transitionService._pluginapi
  ._getEvents()
  .map(({ name }) => LABELS[name]);

export const hookLabels: string[] = transition
  .getHooks('onStart')
  .map(({ eventType }) => LABELS[eventType.name]);

// @ts-expect-error -- not an event
transition.getHooks('onStrat');

// @ts-expect-error -- not an event
router.transitionService.getHooks('onStrat');
