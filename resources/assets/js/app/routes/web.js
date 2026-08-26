'use strict';

// resources/assets/js/app/routes/web.js
import { Route } from '#mvc';
import HomeController from '../controllers/HomeController.js';

export function defineWebRoutes() {
  return [
    Route.controller('/app', HomeController, 'index', { name: 'frontend.home' }),
  ];
}

export default defineWebRoutes;
