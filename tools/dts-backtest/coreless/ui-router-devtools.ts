import { UIRouter } from 'ui-router-runtime';
import { observe, record, type Recorder } from 'ui-router-devtools';
import { reportToConsole } from 'ui-router-devtools/console';
import { UIRouterDevtools } from 'ui-router-devtools/define';
import { LazyDevtoolsPlugin } from 'ui-router-devtools/lazy';
import { litViewLocator } from 'ui-router-devtools/lit-ui-router';
import { layoutNested, renderMapSvg } from 'ui-router-devtools/map';
import { reportToPerformance } from 'ui-router-devtools/performance';
import { DevtoolsPlugin } from 'ui-router-devtools/plugin';
import { settled } from 'ui-router-devtools/testing';
import { tokensCss } from 'ui-router-devtools/tokens';
import 'ui-router-devtools/tokens.css';

// @ts-expect-error -- proves this program has no core: the directive is unused, and fails, once it resolves
export type Core = import('@uirouter/core').UIRouter;

const router = new UIRouter();

const recorder: Recorder = record(router);

export const element: UIRouterDevtools = router.plugin(DevtoolsPlugin, {
  viewLocator: litViewLocator,
}).element;

export const lazy: LazyDevtoolsPlugin = router.plugin(LazyDevtoolsPlugin, {
  history: 100,
});

export const stops: (() => void)[] = [
  observe(router, () => {}),
  reportToConsole(recorder),
  reportToPerformance(recorder),
];

export const done: Promise<void> = settled(recorder);

export const figure: string = renderMapSvg(
  layoutNested({
    states: [{ name: 'app' }],
    size: { width: 480, height: 240 },
  }),
  [],
  { title: 'The app' },
);

export const sheet: string = tokensCss();
