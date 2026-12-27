// types <ui-router>, <ui-view> and routerContext for the runtime's router
import type {} from 'lit-ui-router/runtime/tag-map';
import { registerAppModules } from 'sample-app-shared/app/global/appModules.js';
import AppConfig from 'sample-app-lit-vanilla/app/global/appConfig.js';
import AuthService from 'sample-app-lit-vanilla/app/global/authService.js';
import App from 'sample-app-lit-vanilla/app/main/App.js';
import Compose from 'sample-app-lit-vanilla/app/mymessages/Compose.js';
import MessageList from 'sample-app-lit-vanilla/app/mymessages/MessageList.js';

// The vanilla app's modules, on ui-router-runtime: vite.config.ts and
// tsconfig.json alias @uirouter/core and lit-ui-router for every importer.
registerAppModules({ AppConfig, AuthService, App, Compose, MessageList });

const [{ boot }, { configureRouter }] = await Promise.all([
  import('sample-app-shared/boot.js'),
  import('sample-app-shared/router.config.runtime.js'),
]);

await boot(configureRouter);
