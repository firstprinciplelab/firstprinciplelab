'use strict';

// resources/assets/js/app/router/postRouter.js
import { Router } from '#mvc';

export function createPostRouter(options = {}) {
  return new Router({
    routes: options.routes || [],
    outlet: options.outlet || '#app',
    interceptLinks: true,
    interceptForms: true,
    ...options,
  });
}
