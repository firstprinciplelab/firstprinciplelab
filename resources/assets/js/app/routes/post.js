'use strict';

// resources/assets/js/app/routes/post.js
import { Route } from '#mvc';

export function definePostRoutes(dependencies = {}) {
  const Controller = dependencies.Controller;
  if (!Controller) throw new TypeError('Post routes require a Controller dependency.');
  return [
    Route.controller('/post', Controller, 'index', { name: 'post.index' }),
  ];
}
