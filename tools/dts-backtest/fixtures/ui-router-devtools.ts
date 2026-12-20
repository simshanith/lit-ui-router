import { UIRouter } from '@uirouter/core';
import { UIRouter as RuntimeRouter } from 'ui-router-runtime';
import {
  observedEdges,
  record,
  type ObservedEdge,
  type Recorder,
  type RouterEvent,
  type Session,
  type SpanRecord,
  viewTree,
  type ViewNode,
} from 'ui-router-devtools';
import { reportToConsole } from 'ui-router-devtools/console';
import { UIRouterDevtools } from 'ui-router-devtools/define';
import { litViewLocator } from 'ui-router-devtools/lit-ui-router';
import {
  layoutNested,
  renderMapSvg,
  route,
  type MapSvgEdge,
  type NestedLayout,
  type Routed,
} from 'ui-router-devtools/map';
import { reportToPerformance } from 'ui-router-devtools/performance';
import {
  DevtoolsPlugin,
  type DevtoolsPluginOptions,
} from 'ui-router-devtools/plugin';
import {
  type NormalisedTransition,
  settled,
  transitions,
} from 'ui-router-devtools/testing';
import { TOKENS, tokensCss, type TokenName } from 'ui-router-devtools/tokens';
import 'ui-router-devtools/tokens.css';

const router = new UIRouter();

const runtimeRouter = new RuntimeRouter();

const options: DevtoolsPluginOptions = {
  timeResolves: true,
  redaction: { params: ['id'] },
  viewLocator: litViewLocator,
};

const element: UIRouterDevtools = router.plugin(
  DevtoolsPlugin,
  options,
).element;

export const runtimeElement: UIRouterDevtools = runtimeRouter.plugin(
  DevtoolsPlugin,
  options,
).element;

const recorder: Recorder = record(router, { limit: 500 });

export const runtimeRecorder: Recorder = record(runtimeRouter, { limit: 500 });

const session: Session = recorder.session({ messages: false });

export const events: readonly RouterEvent[] = session.events;

export const edges: ObservedEdge[] = observedEdges(session);

export const views: ViewNode[] = viewTree([]);

export const log: NormalisedTransition[] = transitions(recorder);

export const stops: (() => void)[] = [
  reportToConsole(recorder),
  reportToPerformance(recorder.events),
];

const span: SpanRecord | undefined = element.spans[0];

if (span) element.addSpan(span);

export const done: Promise<void> = settled(recorder);

export const created: UIRouterDevtools =
  document.createElement('ui-router-devtools');

export const constructed: UIRouterDevtools = new UIRouterDevtools();

export const layout: NestedLayout = layoutNested({
  states: [{ name: 'app' }, { name: 'app.home', parent: 'app' }],
  size: { width: 480, height: 240 },
  current: 'app.home',
});

const mapEdges: MapSvgEdge[] = [
  { from: 'app', to: 'app.home', style: 'redirect' },
];

export const figure: string = renderMapSvg(layout, mapEdges, {
  label: 'The app',
});

export const routed: Routed[] = route([], []);

export const tokenName: TokenName = 'ink';

export const [light, dark]: readonly [string, string] = TOKENS.ink;

export const sheet: string = tokensCss();
