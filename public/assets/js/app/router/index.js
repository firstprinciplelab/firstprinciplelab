'use strict';

// resources/assets/js/app/router/index.js
import { Router } from '#mvc';
import { defineWebRoutes } from '../routes/web.js';

export function createAppRouter({ runtime, store } = {}) {
  return new Router({
    routes: defineWebRoutes(),
    outlet: '#app',
    runtime,
    store,
    interceptLinks: true,
    interceptForms: true,
    navigationTimeoutMs: 15000,
  });
}
