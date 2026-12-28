import { registerAppModules } from 'sample-app-shared/app/global/appModules.js';
// Carries the registry into ui-router-effect's route snapshot.
import type {} from 'ui-router-registry/effect';

import AppConfig from './app/global/appConfig.js';
import AuthService from './app/global/authService.js';
import requireAuth from './app/global/requiresAuth.hook.js';
import App from './app/main/App.js';
import Compose from './app/mymessages/Compose.js';
import MessageList from './app/mymessages/MessageList.js';

// The bootstrap is shared; this app's identity is the reactivity-idiom
// modules registered here, which the shared code reads back lazily.
//
// No router wiring and no core plugin: app state lives in Effect
// SubscriptionRefs, and components follow them through the RefController /
// RouterRefController from lit-ui-router-effect. The router's own ref is attached
// lazily per router (one onSuccess hook, keyed in a WeakMap) the first time a
// component asks for it.
//
// The one transition hook this app owns is the "requires auth" guard, an
// Effect `onBefore` hook from ui-router-effect; the rest are the shared ones.
registerAppModules({
  AppConfig,
  AuthService,
  App,
  Compose,
  MessageList,
  requireAuth,
});

await import('sample-app-shared/main.js');
